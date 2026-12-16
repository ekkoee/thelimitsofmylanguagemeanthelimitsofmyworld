import { GEMINI_KEY_STORAGE, loadSettings } from '../core/storage';
import { cacheKey, getCached, pruneCache, putCached } from '../core/cache';
import { fetchWithTimeout } from '../providers/base';
import { paraphraseForMT } from '../core/paraphrase';
import { TaskQueue } from '../core/queue';
import { getProvider, TranslationProvider } from '../providers/index';
import { segment } from '../core/segmentation';
import { findTermMatches, lookupGlossary, TermMatch } from '../core/glossary';
import { toTraditional } from '../core/st2t';
import { FREE_FALLBACK, LlmBatcher, isQuotaError, isTransientError, isUnusableResponse } from '../core/llm-batcher';
import { AlignedPair, LookupResponse, RuntimeMessage, Settings, TranslateBatchResponse, TranslateResponse, WordLookup } from '../core/types';
import { friendlyTranslateError, redactSecrets } from '../core/errors';
import { setUiLang, t } from '../core/i18n';
import { buildImageTextBody, echoesEnglish, parseImageText, shouldSkipImageText, translateImageSequential } from '../providers/gemini-image';
import { normalizeGeminiKey } from '../core/gemini-key';
import { bindQuota, emptyQuotaState, fingerprintKey, migrateQuotaState, quotaForKey, setQuotaAlign, setQuotaReady, QuotaState } from '../core/quota-router';

const queue = new TaskQueue(4);

// --- LLM request pacing ------------------------------------------------------
// Free-tier LLM keys (Gemini/OpenAI) enforce strict per-minute request caps.
// TaskQueue limits concurrency, but fast LLM responses still let a long X
// thread burn through the per-minute budget → 429 halfway down the page (top
// translates, bottom shows retry buttons). This gate spaces LLM request
// *starts* so a burst becomes a steady trickle.
// Free Google/Microsoft endpoints are unmetered for our purposes and skip it.
// Adaptive: fast by default (250ms between request starts); after a
// quota/unusable-response fallback, drop back to the conservative 1200ms
// spacing for 60s so we do not hammer a rate-limited free tier.
const LLM_SPACING_FAST_MS = 250;
const LLM_SPACING_SLOW_MS = 1200;
let llmSpacing = LLM_SPACING_FAST_MS;
let llmCalmAt = 0;
function penalizeLLM(): void {
  llmSpacing = LLM_SPACING_SLOW_MS;
  llmCalmAt = Date.now() + 60_000;
}
let lastLLMStart = 0;
/** Space LLM request starts (free-tier RPM protection). Only waits when the
 *  previous request started less than the current spacing ago — the first
 *  batch after idle goes immediately instead of paying a gratuitous wait. */
let imageGate: Promise<void> = Promise.resolve();
function withImageLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = imageGate.then(fn, fn);
  imageGate = run.then(() => undefined, () => undefined);
  return run;
}

function paceLLM(): Promise<void> {
  if (Date.now() > llmCalmAt) llmSpacing = LLM_SPACING_FAST_MS;
  const wait = llmSpacing - (Date.now() - lastLLMStart);
  lastLLMStart = Date.now() + Math.max(0, wait);
  return wait > 0 ? new Promise<void>((r) => setTimeout(r, wait)) : Promise.resolve();
}
/** True for metered LLM providers (everything except the free MT endpoints). */
function isMetered(p: { id: string }): boolean {
  return p.id !== 'google' && p.id !== 'microsoft';
}

// --- LLM request batching ----------------------------------------------------
// A long X thread fires one `translate` message per tweet in a burst. Without
// batching, each becomes its own LLM request: with per-minute caps on free
// keys that's both slow (paced 1.2s apart) and quota-hungry (429 halfway down
// → manual retry buttons). LlmBatcher (src/core/llm-batcher.ts) gathers
// messages arriving within a short window and serves them with as few
// provider.translate calls as possible, then fans results back to each caller.
const llmBatcher = new LlmBatcher({
  pace: paceLLM,
  run: (fn) => queue.run(fn),
  // Free-tier minute quota exhausted mid-thread: don't leave the rest of the
  // page on manual retry buttons — finish the batch on the free engine.
  // withFreeFallback already retries a throttled Google block on Microsoft.
  // Batch failed (LLM quota 429 OR unusable response like malformed JSON):
  // don't leave the rest of the page on manual retry buttons — finish the
  // batch on the free engine. withFreeFallback retries a throttled Google
  // block on Microsoft. The user's chosen engine is unchanged; this only
  // covers the failed batch.
  // NOTE: start from the FREE engine explicitly. req.settings.provider is the
  // LLM that just failed (e.g. gemini) — withFreeFallback would otherwise retry
  // the same exhausted LLM instead of falling back (it only Google→Microsoft).
  onBatchFallback: (reqs) => (penalizeLLM(), Promise.all(reqs.map((req) => queue.run(async () => {
    const freeSettings = { ...req.settings, provider: 'google' as const };
    const pairs = await withFreeFallback(freeSettings, async (p) => {
      const raw = await translateWith(p, paraphraseForMT(req.text), req.settings, {
        mode: req.mode, pageTitle: req.pageTitle,
      });
      return correctTerminology(req.text, raw, req.settings, p, req.pageTitle);
    });
    return pairs;
  })))),
}, { windowMs: 60, maxSentences: 10, maxChars: 1600 });

const QUOTA_KEY = 'ibt_quota';
let quotaState: QuotaState = emptyQuotaState();
function persistQuota(): void {
  void chrome.storage.local.set({ [QUOTA_KEY]: quotaState });
}
function bindCurrentQuota(): void {
  bindQuota({ state: quotaState, persist: persistQuota });
}
const quotaReady = chrome.storage.local.get(QUOTA_KEY).then((raw) => {
  const saved = raw?.[QUOTA_KEY];
  quotaState = migrateQuotaState(saved);
  if (saved && !(saved as { keyId?: string }).keyId) persistQuota();
  bindCurrentQuota();
}).catch(() => {
  bindCurrentQuota();
});
setQuotaReady(quotaReady);
setQuotaAlign(async (key) => {
  await quotaReady;
  const id = await fingerprintKey(key);
  const next = quotaForKey(quotaState, id);
  if (next === quotaState) return;
  quotaState = next;
  persistQuota();
  bindCurrentQuota();
});

function logHost(url: string | undefined): string {
  if (!url) return '';
  try { return new URL(url).host; } catch { return ''; }
}

function logErr(err: unknown): string {
  return redactSecrets(String((err as Error)?.message || err)).slice(0, 160);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.ibt_settings) {
    const prevLang = (changes.ibt_settings.oldValue as { uiLang?: string } | undefined)?.uiLang || '';
    const nextLang = (changes.ibt_settings.newValue as { uiLang?: string } | undefined)?.uiLang || '';
    if (prevLang !== nextLang) void ensureImageMenu();
  }
  if (area !== 'local' || !changes[GEMINI_KEY_STORAGE]) return;
  const prev = normalizeGeminiKey(typeof changes[GEMINI_KEY_STORAGE].oldValue === 'string' ? changes[GEMINI_KEY_STORAGE].oldValue : '');
  const nextKey = normalizeGeminiKey(typeof changes[GEMINI_KEY_STORAGE].newValue === 'string' ? changes[GEMINI_KEY_STORAGE].newValue : '');
  if (prev === nextKey) return;
  void fingerprintKey(nextKey).then((id) => {
    quotaState = quotaForKey(quotaState, id);
    persistQuota();
    bindCurrentQuota();
  });
});

chrome.runtime.onInstalled.addListener(() => { loadSettings(); void ensureImageMenu(); });
chrome.runtime.onStartup.addListener(() => { void ensureImageMenu(); });
// Keep the translation cache bounded (see core/cache.ts). Cheap when under budget.
void pruneCache().catch(() => {});
void ensureImageMenu();

async function ensureImageMenu(): Promise<void> {
  const settings = await loadSettings().catch(() => null);
  setUiLang(settings?.uiLang || '');
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'ibt-translate-image',
      title: t('contextImage'),
      contexts: ['image'],
    }, () => void chrome.runtime.lastError);
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId !== 'ibt-translate-image') return;
  void deliverImageClick(tab.id, info.srcUrl || '');
});

async function deliverImageClick(tabId: number, srcUrl: string): Promise<void> {
  const send = () => chrome.tabs.sendMessage(tabId, { type: 'ibt-image', srcUrl });
  try {
    await send();
    return;
  } catch { /* the page has no content script yet */ }
  try {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ['bilingual.css'] });
    await chrome.scripting.executeScript({ target: { tabId }, files: ['image-inject.js'] });
    await send();
  } catch (err) {
    console.log('[IBT] image inject failed', logErr(err));
  }
}

// Alt+A command. Granted activeTab for the tab where it was pressed, so we can
// inject the whole-page translator into THAT tab only — no broad host access.
const AUTO_SITE = /^https?:\/\/([^/]*\.)?(x\.com|twitter\.com|reddit\.com|youtube\.com)\//i;
// Shared Alt+A logic: used by chrome.commands.onCommand AND by the
// alt-a-global content script (which forwards keypresses from non-auto sites
// when the command binding is missing, e.g. after reinstall with a new ID).
async function handleAltA(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (!tab?.id) return;
  if (tab.url && AUTO_SITE.test(tab.url)) {
    // these sites already auto-translate → toggle show/hide of the translations
    chrome.tabs.sendMessage(tab.id, { type: 'ibt-toggle-visibility' }).catch(() => {});
    return;
  }
  try {
    // Prefer the content script already on the page (LinkedIn included).
    // The listener calls sendResponse; a missing script rejects instead.
    await chrome.tabs.sendMessage(tab.id, { type: 'ibt-toggle-page' });
    console.log('[IBT] command delivered to content script', logHost(tab.url));
    return;
  } catch (err) {
    console.log('[IBT] command message failed', logHost(tab.url), logErr(err));
  }
  try {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['bilingual.css'] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['universal-inject.js'] });
    console.log('[IBT] command inject fallback', logHost(tab.url));
  } catch (e) {
    console.log('[IBT] inject skipped:', logErr(e));
  }
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  console.log('[IBT] command:', command, '→', logHost(tab?.url));
  if (command !== 'toggle-page-translation') return;
  await handleAltA(tab);
});

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  if (sender?.id !== chrome.runtime.id) return;
  if (msg?.type === 'translate') {
    handleTranslate(msg.text, { title: msg.title, mode: msg.mode })
      .then((pairs) => sendResponse({ ok: true, pairs } satisfies TranslateResponse))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'page') } satisfies TranslateResponse));
    return true; // async response
  }
  if (msg?.type === 'translateBatch') {
    handleTranslateBatch(msg.texts)
      .then((translations) => sendResponse({ ok: true, translations } satisfies TranslateBatchResponse))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'page') } satisfies TranslateBatchResponse));
    return true; // async response
  }
  if (msg?.type === 'ibt-fetch-image') {
    fetchImageBytes(msg.url)
      .then((got) => sendResponse(got ? { ok: true, ...got } : { ok: false }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'ibt-capture-tab') {
    const windowId = sender.tab?.windowId;
    chrome.tabs.captureVisibleTab(windowId ?? chrome.windows.WINDOW_ID_CURRENT, { format: 'png' }, (dataUrl) => {
      const err = chrome.runtime.lastError;
      if (err || !dataUrl) sendResponse({ ok: false, error: err?.message || 'capture failed' });
      else sendResponse({ ok: true, dataUrl });
    });
    return true;
  }
  if (msg?.type === 'ibt-ocr-blocks') {
    ocrBlocks(msg.mime, msg.data)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'image') }));
    return true;
  }
  if (msg?.type === 'ibt-translate-blocks') {
    translateImageBlocks(msg.lines || [])
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'image') }));
    return true;
  }
  if (msg?.type === 'ibt-ocr-translate') {
    ocrTranslate(msg.mime, msg.data)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'image') }));
    return true;
  }
  if (msg?.type === 'ibt-translate-image') {
    translateImageMessage(msg.mime, msg.data)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: friendlyTranslateError(err, 'image') }));
    return true;
  }
  if (msg?.type === 'lookup') {
    handleLookup(msg.text)
      .then((lookup) => sendResponse({ ok: true, lookup } satisfies LookupResponse))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) } satisfies LookupResponse));
    return true; // async response
  }
  return false;
});

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function fetchImageBytes(url: string): Promise<{ mime: string; data: string } | null> {
  try {
    const res = await fetchWithTimeout(url, {}, 15000);
    if (!res.ok) {
      console.log('[IBT] image fetch failed', res.status, logHost(url));
      return null;
    }
    const mime = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!mime.startsWith('image/')) return null;
    const data = bytesToBase64(new Uint8Array(await res.arrayBuffer()));
    console.log('[IBT] image fetch ok', mime, data.length);
    return { mime, data };
  } catch (err) {
    console.log('[IBT] image fetch blocked', logErr(err), logHost(url));
    return null;
  }
}

const imageInflight = new Map<string, Promise<{ text: string; regions: { textEn: string; textZh: string; box?: [number, number, number, number] }[]; model: string }>>();

async function translateImageMessage(mime: string, data: string) {
  const settings = await loadSettings();
  const key = normalizeGeminiKey(settings.apiKeys.gemini);
  if (!key) throw new Error('NO_API_KEY:image');
  const sig = `${data.length}:${data.slice(0, 48)}:${data.slice(-24)}`;
  const hit = imageInflight.get(sig);
  if (hit) {
    console.log('[IBT] image gemini deduped');
    return hit;
  }
  const job = withImageLock(async () => {
    await quotaReady;
    const got = await translateImageSequential({
      key,
      model: settings.model,
      imageModel: settings.imageModel,
      mime,
      data,
      quotaState,
      onQuota: persistQuota,
    });
    const regions = [];
    for (const region of got.regions) {
      const textZh = toTraditional(await chineseLine(region.textEn, region.textZh, settings));
      if (!textZh) continue;
      regions.push({ ...region, textZh });
    }
    const text = regions.map((r) => r.textZh).join('\n') || await chineseLine('', got.text, settings);
    if (!text && got.regions.some((r) => r.textEn)) throw new Error('IMAGE_ECHO');
    return { text, regions, model: got.model };
  });
  imageInflight.set(sig, job);
  try { return await job; } finally { imageInflight.delete(sig); }
}

async function ensureOffscreen(): Promise<void> {
  if (chrome.runtime.getContexts) {
    const existing = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (existing.length) return;
  }
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Local OCR for image translation runs in a worker so the page stays responsive.',
    });
  } catch (err) {
    if (!/single offscreen/i.test(String((err as Error)?.message || err))) throw err;
  }
}

async function translateOcrLines(lines: string[]): Promise<string[]> {
  if (!lines.length) return [];
  const settings = await loadSettings();
  // Image text never enters the page Gemini batcher. The free engines only.
  const free = { ...settings, provider: 'google' as const, model: '' };
  const numbered = lines.map((line, i) => `(${i}) ${line}`).join('\n');
  try {
    const pairs = await withFreeFallback(free, async (p) => (p.translateBlock ? p.translateBlock(numbered, free) : []));
    const text = toTraditional(pairs.map((p) => p.t).join(''));
    const found = new Map<number, string>();
    for (const line of text.split(/\n/)) {
      const match = /^\((\d+)\)\s*(.*)$/.exec(line.trim());
      if (match) found.set(Number(match[1]), match[2].trim());
    }
    if ([...found.keys()].length === lines.length) return lines.map((_, i) => found.get(i) || '');
  } catch (err) {
    console.log('[IBT] ocr batch translate failed', logErr(err));
  }
  const out: string[] = [];
  for (const line of lines) {
    const pairs = await withFreeFallback(free, async (p) => (p.translateBlock ? p.translateBlock(line, free) : []));
    out.push(toTraditional(pairs.map((p) => p.t).join('').trim()));
  }
  return out;
}

const blockCache = new Map<string, { lines: string[]; model: string }>();

async function ocrBlocks(mime: string, data: string): Promise<{ regions: { text: string; box: [number, number, number, number]; glyph?: number }[]; ms: number }> {
  await ensureOffscreen();
  const t0 = Date.now();
  const ocr = await chrome.runtime.sendMessage({ type: 'ibt-offscreen-ocr', mime, data }) as {
    ok?: boolean; error?: string; ms?: number; regions?: { text: string; box: [number, number, number, number]; glyph?: number }[];
  };
  if (!ocr?.ok) throw new Error(ocr?.error || '本機文字辨識失敗');
  const regions = (ocr.regions || []).filter((region) => region.text && region.box && !shouldSkipImageText(region.text));
  console.log('[IBT] image ocr', Date.now() - t0, 'ms regions', regions.length);
  return { regions, ms: ocr.ms || Date.now() - t0 };
}

async function translateImageBlocks(lines: string[]): Promise<{ lines: string[]; model: string; ms: number }> {
  const settings = await loadSettings();
  const key = normalizeGeminiKey(settings.apiKeys.gemini);
  if (!key) throw new Error('NO_API_KEY:image');
  const model = settings.model && /^gemini/i.test(settings.model) ? settings.model : 'gemini-3.5-flash-lite';
  const sig = `${model}\n${lines.join('\n')}`;
  const cached = blockCache.get(sig);
  if (cached) {
    console.log('[IBT] image gemini text cache', model);
    return { ...cached, ms: 0 };
  }
  const t0 = Date.now();
  const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(buildImageTextBody(model, lines)),
  }, 25000);
  const raw = await res.text();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${raw.slice(0, 180)}`);
  const json = JSON.parse(raw) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const content = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
  const translated = parseImageText(content, lines.length).map((line, i) => toTraditional(line || lines[i]));
  if (translated.length !== lines.length) throw new Error('Gemini image text');
  const ms = Date.now() - t0;
  console.log('[IBT] image gemini text', ms, 'ms model', model, 'blocks', lines.length);
  blockCache.set(sig, { lines: translated, model });
  return { lines: translated, model, ms };
}

async function ocrTranslate(mime: string, data: string): Promise<{ regions: { textEn: string; textZh: string; box?: [number, number, number, number]; glyph?: number }[]; ms: number }> {
  await ensureOffscreen();
  const ocr = await chrome.runtime.sendMessage({ type: 'ibt-offscreen-ocr', mime, data }) as {
    ok?: boolean; error?: string; ms?: number; regions?: { text: string; box: [number, number, number, number]; glyph?: number }[];
  };
  if (!ocr?.ok) throw new Error(ocr?.error || '本機文字辨識失敗');
  const kept = (ocr.regions || []).filter((region) => region.text && region.box && !shouldSkipImageText(region.text));
  const translated = await translateOcrLines(kept.map((region) => region.text));
  const regions = kept.map((region, i) => ({
    textEn: region.text,
    textZh: translated[i] || '',
    box: region.box,
    glyph: region.glyph,
  })).filter((region) => region.textZh && !echoesEnglish(region.textEn, region.textZh));
  console.log('[IBT] ocr translate', ocr.ms, 'kept', regions.length);
  return { regions, ms: ocr.ms || 0 };
}

async function chineseLine(en: string, zh: string, settings: Settings): Promise<string> {
  if (zh && !echoesEnglish(en || zh, zh)) return zh;
  const source = (en || '').trim();
  if (!source) return '';
  try {
    const free = { ...settings, provider: 'google' as const, model: '' };
    const pairs = await withFreeFallback(free, (p) => translateWith(p, source, free, { mode: 'prose' }));
    const t = pairs.map((p) => p.t).join('').trim();
    if (t && !echoesEnglish(source, t)) return t;
  } catch (err) {
    console.log('[IBT] image text fallback failed', logErr(err));
  }
  return '';
}

async function handleTranslate(
  text: string,
  opts?: { title?: string; mode?: 'prose' | 'subtitle' },
): Promise<AlignedPair[]> {
  const clean = text.trim();
  if (!clean) return [];
  const settings = await loadSettings();

  const target = cacheTarget(settings);
  const key = cacheKey(settings.provider, settings.model, target, clean);

  if (settings.cacheEnabled) {
    const hit = await getCached([key], true);
    const cached = hit.get(key);
    if (cached) { try { return JSON.parse(cached) as AlignedPair[]; } catch { /* ignore */ } }
  }

  // Carry the caller's register + page title to the LLM prompt. A missing mode
  // defaults to 'subtitle' (preserves prior behavior); pageTitle is prose-only.
  const llmOpts = { mode: opts?.mode ?? 'subtitle', pageTitle: opts?.title } as const;
  const provider = getProvider(settings.provider);
  let pairs: AlignedPair[];
  if (isMetered(provider)) {
    // Metered LLM: coalesce burst requests (X threads etc.) into shared
    // provider calls — far fewer requests, no per-tweet pacing delay.
    pairs = await llmBatcher.submit({
      text: clean, settings, provider, mode: llmOpts.mode, pageTitle: llmOpts.pageTitle,
    });
  } else {
    pairs = await queue.run(() => withFreeFallback(settings, async (p) => {
      // Free MT renders plain English far more naturally than idiom-heavy social
      // copy, so paraphrase idioms into plain equivalents before the request.
      // English→English only (injected Chinese would flip Google's language
      // detection). Glossary correction below still uses the ORIGINAL source.
      const raw = await translateWith(p, paraphraseForMT(clean), settings, llmOpts);
      // Free engines mistranslate AI/tech terms; correct against the glossary with
      // the provider that actually translated (Google may have fallen back to MS).
      const corrected = await correctTerminology(clean, raw, settings, p, opts?.title);
      // Echo guard (圖二): a free engine occasionally returns the source text as
      // its own "translation" (seen with Korean). Any language should come back
      // as Chinese — an echo means this engine failed, so throw to trigger the
      // other free engine via withFreeFallback instead of showing the echo.
      if (isEcho(clean, corrected)) throw new Error('IBT_ECHO');
      return corrected;
    }));
  }

  // Never cache a result with a blank line for real text: it would show an empty
  // line on every later visit. A free-engine fallback for an LLM request is cached
  // under the free engine's own key, so the LLM gets another chance next time.
  const complete = pairs.length > 0 && pairs.every((p) => p.t.trim() || !/\p{L}/u.test(p.o));
  if (settings.cacheEnabled && complete) {
    const fellBack = FREE_FALLBACK.has(pairs);
    const freeSettings = { ...settings, provider: 'google' as const, model: '' };
    const storeKey = fellBack ? cacheKey('google', '', cacheTarget(freeSettings), clean) : key;
    await putCached(new Map([[storeKey, JSON.stringify(pairs)]]), true);
  }
  return pairs;
}

// Word/selection lookup for the double-click popup. Reuses the same provider, queue
// and cache as translation — just a different value shape (translation + detected
// source language + optional dictionary). Providers without a dedicated lookup()
// (the LLM engines) fall back to a plain translation.
async function handleLookup(text: string): Promise<WordLookup> {
  const clean = text.trim();
  if (!clean) return { translation: '', sourceLang: '' };
  // Double-click lookups always use the free Google endpoint, whatever engine is selected for page
  // translation: it returns the dictionary card (part of speech + meanings) and the detected
  // language for TTS, which an LLM cannot, and it costs no Gemini quota. (Sent through Gemini, a
  // single word came back as an echo / unparseable response and the popup showed "translation failed".)
  const settings = { ...await loadSettings(), provider: 'google' as const, model: '' };

  // Glossary short-circuit: a whole-selection term hit answers instantly,
  // no API call, no quota burned.
  const glossaryHit = lookupGlossary(clean);
  if (glossaryHit !== null) {
    return {
      translation: glossaryHit,
      sourceLang: settings.sourceLang && settings.sourceLang !== 'auto' ? settings.sourceLang : '',
    };
  }

  // Separate cache namespace ('wl') so a lookup's richer value never collides with a
  // plain translation of the same text.
  const key = cacheKey(settings.provider, settings.model, `${cacheTarget(settings)}|wl`, clean);
  if (settings.cacheEnabled) {
    const hit = await getCached([key], true);
    const cached = hit.get(key);
    if (cached) { try { return JSON.parse(cached) as WordLookup; } catch { /* ignore */ } }
  }

  const result = await queue.run(() => withFreeFallback(settings, async (provider): Promise<WordLookup> => {
    if (provider.lookup) return provider.lookup(clean, settings);
    // Fallback: no dictionary / language detection, just a translation.
    const pairs = await translateWith(provider, clean, settings);
    const translation = pairs.map((p) => p.t).filter(Boolean).join(' ').trim();
    const sourceLang = settings.sourceLang && settings.sourceLang !== 'auto' ? settings.sourceLang : '';
    return { translation, sourceLang };
  }));

  if (settings.cacheEnabled && result.translation) {
    await putCached(new Map([[key, JSON.stringify(result)]]), true);
  }
  return result;
}

// The free Google gtx endpoint is unofficial and occasionally returns 403/429. When the
// active engine is that free Google one and it gets throttled, transparently retry the
// SAME operation once with the free Microsoft engine, so "always free, no key" keeps
// working. The user's chosen engine is unchanged — this only kicks in for google, only
// on a rate-limit/forbidden, and only once. Other engines (LLMs) surface their error.
async function withFreeFallback<T>(
  settings: Settings,
  run: (provider: TranslationProvider) => Promise<T>,
): Promise<T> {
  try {
    return await run(getProvider(settings.provider));
  } catch (err) {
    // Google free endpoint failed for ANY reason (rate limit, 5xx, ad-blocker,
    // offline…) → try Microsoft. The two endpoints are independent, so a
    // fallback attempt is strictly better than showing an error immediately.
    // If Microsoft fails too, its error propagates to the UI as before.
    if (settings.provider === 'google') {
      console.warn(`[IBT] Google free endpoint failed (${logErr(err).slice(0, 80)}) → falling back to Microsoft`);
      return run(getProvider('microsoft'));
    }
    throw err;
  }
}

// True when the "translation" is just the source text echoed back (punctuation /
// whitespace / quote-style differences ignored). Only fires when the source is
// clearly NOT already the target language (has Hangul/Kana/Latin/…) and is long
// enough that an identical round-trip can't be a legit proper-noun keep.
function isEcho(source: string, pairs: AlignedPair[]): boolean {
  const norm = (s: string) => s.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
  const src = norm(source);
  if (src.length < 8) return false;
  // Source must contain a non-Han letter (Hangul/Kana/Latin/…) — otherwise an
  // identical round-trip is expected (already-target-language text).
  if (!/[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/u.test(source)) return false;
  const out = norm(pairs.map((p) => p.t).join(''));
  return out.length > 0 && out === src;
}

async function translateWith(
  provider: ReturnType<typeof getProvider>,
  text: string,
  settings: Settings,
  opts?: { mode?: 'prose' | 'subtitle'; pageTitle?: string },
): Promise<AlignedPair[]> {
  // Preferred: provider aligns the whole block itself (free Google engine).
  if (provider.translateBlock) return provider.translateBlock(text, settings);

  // Fallback: segment here, then run the sentence-aligned LLM translate.
  if (provider.translate) {
    const sentences = segment(text, settings.sourceLang);
    const translations = await provider.translate(
      {
        sentences, targetLang: settings.targetLang, sourceLang: settings.sourceLang,
        mode: opts?.mode, pageTitle: opts?.pageTitle,
      },
      settings,
    );
    return sentences.map((o, i) => ({ o, t: translations[i] ?? '' }));
  }
  throw new Error('provider has no translate capability');
}

// Post-translation terminology correction for the free engines (google/microsoft).
//
// Free endpoints mistranslate AI/tech terms that LLM engines get right
// ("open-weights" → 開放重量機型, "chain-of-thought" → 思路連鎖). After the normal
// translation completes, glossary terms found in the source are corrected:
//
//   L1 — isolated-rendering swap: translate the term ALONE through the same
//        engine; if that rendering appears in the full translation, swap it for
//        the canonical form. Isolated renderings are persistently cached, so each
//        term costs one tiny request, ever.
//   L2 — known-bad list: empirically observed wrong renderings per entry,
//        replaced whenever the source contains the English term (covers cases
//        where the isolated rendering is already canonical but the in-context
//        one isn't, e.g. MS renders "knowledge distillation" as 知識提煉 alone
//        but 知識萃取 in a sentence).
//
// L2 and CJK-canonical L1 replacements only apply to Traditional targets; we
// never inject Traditional spans into Simplified output (no mixed-script text).
// Pre-translation substitution was tried and rejected: injected Chinese flips
// Google's auto language detection (text comes back untranslated).
const MAX_TERM_PROBES = 8; // extra per-paragraph requests, first-seen terms only
const TRAD_TARGET_RE = /tw|hant|hk/i;
const CJK_RE = /[\u4e00-\u9fff]/;
// Free MT engines (no key) — the simplified-leak safety net applies to these.
const FREE_ENGINE_IDS = new Set(['google', 'microsoft']);

async function correctTerminology(
  source: string,
  pairs: AlignedPair[],
  settings: Settings,
  provider: TranslationProvider,
  pageTitle?: string,
): Promise<AlignedPair[]> {
  const tradTarget = TRAD_TARGET_RE.test(settings.targetLangCode || '');
  const matches = findTermMatches(source, [pageTitle ?? '', source].join('\n'));
  const terms = matches.filter((m) => m.en.length <= 60);
  // Simplified-leak safety net: free engines occasionally emit simplified chars
  // for a Traditional target. Runs even when no glossary terms matched.
  const useSt2t = tradTarget && FREE_ENGINE_IDS.has(provider.id);
  if (!terms.length) {
    return useSt2t ? applySt2t(pairs) : pairs;
  }

  // Isolated renderings, persistently cached. NOTE: called directly, NOT through
  // the TaskQueue — correctTerminology already runs inside a queued task and
  // re-entering the queue can deadlock when all slots are held by waiters.
  const renderings = new Map<string, string>();
  const keys = terms.map((m) => termCacheKey(provider.id, settings, m.en));
  const hit = settings.cacheEnabled ? await getCached(keys, true) : new Map<string, string>();
  const missing: TermMatch[] = [];
  terms.forEach((m, i) => {
    const c = hit.get(keys[i]);
    if (c) renderings.set(m.en.toLowerCase(), c);
    else missing.push(m);
  });
  await Promise.all(missing.slice(0, MAX_TERM_PROBES).map(async (m) => {
    try {
      const t = await translateTermAlone(provider, m.en, settings);
      if (t) {
        renderings.set(m.en.toLowerCase(), t);
        if (settings.cacheEnabled) {
          await putCached(new Map([[termCacheKey(provider.id, settings, m.en), t]]), true);
        }
      }
    } catch { /* probe failed → skip L1 for this term, L2 may still fire */ }
  }));

  let changed = false;
  const out = pairs.map((pair) => {
    let t = pair.t;
    for (const m of terms) {
      // L1: engine's own isolated rendering → canonical form
      const r = renderings.get(m.en.toLowerCase());
      if (r && r.trim().length >= 2 && r !== m.zh && !m.zh.includes(r) && t.includes(r)) {
        // never inject Traditional into Simplified output
        if (tradTarget || !CJK_RE.test(m.zh)) {
          t = t.split(r).join(m.zh);
          changed = true;
        }
      }
      // L2: known-bad renderings → canonical (Traditional targets only)
      if (tradTarget && m.bad.length) {
        for (const b of m.bad) {
          const [span, fix] = Array.isArray(b) ? b : [b, m.zh];
          if (span.length >= 2 && !fix.includes(span) && t.includes(span)) {
            t = t.split(span).join(fix);
            changed = true;
          }
        }
      }
    }
    // Social register (Traditional targets only, source-aware): "account" on
    // social media is 帳號 — 帳戶 is bank-style. Skipped when the source is
    // actually about banking/finance.
    if (tradTarget && /\baccounts?\b/i.test(source) && !/bank|banking|financial|finance|accounting/i.test(source)) {
      if (t.includes('帳戶')) {
        t = t.split('帳戶').join('帳號');
        changed = true;
      }
    }
    return t === pair.t ? pair : { ...pair, t };
  });
  const corrected = changed ? out : pairs;
  // Simplified-leak safety net (free engines, Traditional target only).
  return useSt2t ? applySt2t(corrected) : corrected;
}

// Simplified → Traditional safety net for free-engine output.
function applySt2t(pairs: AlignedPair[]): AlignedPair[] {
  let changed = false;
  const out = pairs.map((pair) => {
    const t = toTraditional(pair.t);
    if (t !== pair.t) changed = true;
    return t === pair.t ? pair : { ...pair, t };
  });
  return changed ? out : pairs;
}

// Translate one glossary term alone through the same free engine.
async function translateTermAlone(
  provider: TranslationProvider,
  term: string,
  settings: Settings,
): Promise<string> {
  if (provider.lookup) {
    return ((await provider.lookup(term, settings)).translation || '').trim();
  }
  if (provider.translateBlock) {
    const pairs = await provider.translateBlock(term, settings);
    return pairs.map((p) => p.t).join(' ').trim();
  }
  return '';
}

// Persistent cache key for isolated term renderings (versioned with the glossary).
function termCacheKey(providerId: string, settings: Settings, term: string): string {
  return cacheKey(providerId, settings.model, `${cacheTarget(settings)}|glossary`, term.toLowerCase());
}

// Cache identity must include the source language too: changing it (e.g. auto → ja)
// changes the LLM prompt, so cached results under the old source would be stale.
function cacheTarget(settings: Settings): string {
  // Free engines (Google/Microsoft) key off the BCP-47 code; LLM engines off the name.
  const usesLangCode = settings.provider === 'google' || settings.provider === 'microsoft';
  const tgt = usesLangCode ? settings.targetLangCode : settings.targetLang;
  // Bump the namespace when post-translation behavior / the LLM prompt changes so
  // stale cached translations are re-fetched instead of served forever.
  const v = usesLangCode ? '#glossary-v2' : '#prompt-v3'; // 1.5.11: idiom rewrite removed, strict LLM alignment
  return `${settings.sourceLang || 'auto'}>${tgt}${v}`;
}

// Translate many independent lines while making as few provider calls as possible.
// LLM providers (Gemini/OpenAI) translate every uncached line in ONE request,
// which is what keeps us under the free-tier per-minute request limit.
async function handleTranslateBatch(texts: string[]): Promise<string[]> {
  const settings = await loadSettings();
  const provider = getProvider(settings.provider);
  const target = cacheTarget(settings);

  const out: string[] = new Array(texts.length).fill('');
  const keys = texts.map((t) => cacheKey(settings.provider, settings.model, target, t.trim()));

  // 1) serve whatever is already cached
  const need: number[] = [];
  if (settings.cacheEnabled) {
    const hit = await getCached(keys, true);
    texts.forEach((_, i) => {
      const c = hit.get(keys[i]);
      if (c) { try { out[i] = (JSON.parse(c) as AlignedPair[]).map((p) => p.t).join(' ').trim(); return; } catch { /* */ } }
      need.push(i);
    });
  } else {
    texts.forEach((_, i) => need.push(i));
  }
  if (!need.length) return out;

  const writeBack = new Map<string, string>();

  if (provider.translate) {
    // one request for all missing lines. Batch is YouTube movie-mode subtitles →
    // subtitle register, no page-title context.
    const sentences = need.map((i) => texts[i].trim());
    if (isMetered(provider)) await paceLLM();
    try {
      const translations = await queue.run(() => provider.translate!(
        { sentences, targetLang: settings.targetLang, sourceLang: settings.sourceLang, mode: 'subtitle' },
        settings,
      ));
      need.forEach((idx, k) => {
        const t = translations[k] ?? '';
        out[idx] = t;
        if (settings.cacheEnabled && t) writeBack.set(keys[idx], JSON.stringify([{ o: texts[idx].trim(), t }] satisfies AlignedPair[]));
      });
    } catch (err) {
      // LLM quota (429) or an unusable response: don't leave the video without subtitles.
      // Finish this batch on the free engine, cached under the free engine's own keys so its
      // lower-quality text is never served later as if it were the LLM's.
      if (!isQuotaError(err) && !isUnusableResponse(err) && !isTransientError(err)) throw err;
      penalizeLLM();
      console.warn('[IBT] subtitle batch fell back to the free engine:', logErr(err).slice(0, 80));
      const freeSettings = { ...settings, provider: 'google' as const, model: '' };
      const freeTarget = cacheTarget(freeSettings);
      const freeKeys = texts.map((t) => cacheKey('google', '', freeTarget, t.trim()));
      await translateSubtitlesFree(texts, need, out, freeSettings, freeKeys, writeBack);
    }
  } else {
    await translateSubtitlesFree(texts, need, out, settings, keys, writeBack);
  }

  if (writeBack.size) await putCached(writeBack, true);
  return out;
}

async function translateSubtitlesFree(
  texts: string[],
  need: number[],
  out: string[],
  settings: Settings,
  keys: string[],
  writeBack: Map<string, string>,
): Promise<void> {
  // One request per sentence on the free engines. A single failed sentence must not throw away the
  // ones that succeeded (a 429 on one request used to reject the whole batch, so everything was
  // retried from scratch and never made progress). Failed sentences stay "" and are retried by the
  // caller later; only when EVERY sentence failed do we surface the error so the caller backs off.
  const results = await Promise.allSettled(need.map((idx) => queue.run(async () => {
    const text = texts[idx].trim();
    const pairs = await withFreeFallback(settings, async (p) => {
      const raw = await translateWith(p, text, settings);
      if (p.id === 'google' || p.id === 'microsoft') {
        return correctTerminology(text, raw, settings, p);
      }
      return raw;
    });
    const t = pairs.map((p) => p.t).join(' ').trim();
    out[idx] = t;
    if (settings.cacheEnabled && t) writeBack.set(keys[idx], JSON.stringify(pairs));
  })));
  if (results.length && results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
}
