import { AlignedPair, Settings, WordLookup } from '../core/types';

export interface TranslateInput {
  sentences: string[];
  targetLang: string;
  sourceLang?: string; // BCP-47 code or 'auto' (detect). Undefined/'auto' → detect.
  pageTitle?: string;  // page title used as background context (prose). Optional → omitted.
  mode?: 'prose' | 'subtitle'; // translation register. Optional → treated as 'subtitle' (current behavior).
}

export interface TranslationProvider {
  id: string;
  /** Sentence-aligned translation (LLM providers). Returns SAME length & order. */
  translate?(input: TranslateInput, settings: Settings): Promise<string[]>;
  /** Whole-block translation that returns its own aligned original/translation pairs.
   *  Free machine-translation engines (Google) use this — one request, perfect alignment. */
  translateBlock?(text: string, settings: Settings): Promise<AlignedPair[]>;
  /** Single-selection lookup for the double-click popup: translation + detected source
   *  language, plus dictionary data when the engine has it (free Google dt=bd). Optional —
   *  providers without it fall back to translate()/translateBlock() in the background. */
  lookup?(text: string, settings: Settings): Promise<WordLookup>;
}

/**
 * fetch() that rides out rate limits. LLM APIs (esp. free-tier keys) 429 when a
 * page fires a burst of requests (e.g. a social feed translating dozens of posts
 * at once). Retries with exponential backoff + jitter, honoring Retry-After when
 * the server sends one. Only 429/503 are retried — anything else returns as-is.
 */
/**
 * fetch() that gives up after `ms`. Before 1.5.11 the LLM and Google calls had no
 * timeout: a hung request left its block on 「翻譯中…」 forever and held one of the
 * four TaskQueue slots, so four hung calls stopped the whole page. The error text
 * contains "timeout", which isTransientError() maps to the free-engine fallback.
 * The timer covers the body too (callers read it inside the same window).
 */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 25000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    // Test doubles may not be real Responses; nothing to buffer then.
    if (typeof (res as Partial<Response>).arrayBuffer !== 'function') return res;
    // Buffer the body under the same deadline, then hand back a plain Response.
    const body = await res.arrayBuffer();
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (err) {
    if (ctrl.signal.aborted) throw new Error(`timeout after ${Math.round(ms / 1000)}s (${new URL(url).host})`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  opts?: { label?: string; maxRetries?: number; noRetry429?: boolean; timeoutMs?: number },
): Promise<Response> {
  const maxRetries = opts?.maxRetries ?? 3;
  let last: Response | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetchWithTimeout(url, init, opts?.timeoutMs ?? 25000);
    // Gemini free-tier 429s take tens of seconds to clear — retrying within a
    // few seconds is pointless and only delays the batch fallback to the free
    // engine. Callers that prefer an immediate fallback set noRetry429.
    if (res.status === 429 && opts?.noRetry429) return res;
    if (res.status !== 429 && res.status !== 503) return res;
    last = res;
    if (attempt === maxRetries) return res;
    const retryAfter = Number(res.headers.get('retry-after'));
    const base = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : Math.min(8000, 1000 * 2 ** attempt); // 1s, 2s, 4s, cap 8s
    await new Promise((r) => setTimeout(r, base * (0.8 + Math.random() * 0.4)));
  }
  return last as Response;
}

export function buildSystemPrompt(
  targetLang: string,
  sourceLang?: string,
  opts?: { pageTitle?: string; mode?: 'prose' | 'subtitle' },
): string {
  const src = sourceLang && sourceLang !== 'auto' ? sourceLang : '';
  const translateLine = src
    ? `Translate each input line from ${src} into ${targetLang}.`
    : `Detect the source language of each input line and translate it into ${targetLang}.`;
  const prose = opts?.mode === 'prose'; // anything else (incl. missing) → subtitle register
  const title = opts?.pageTitle?.trim();

  const lines: string[] = [];

  // Role / register. Prose for web articles & social posts; subtitle otherwise.
  lines.push(prose
    ? `You are a professional translator localizing web article and social-media text into ${targetLang}.`
    : `You are a professional subtitle translator.`);
  lines.push(translateLine);

  // Optional page-title context — background only, never translated or echoed.
  if (title) {
    lines.push(`Context — the page being translated is titled: "${title}". Use this only to disambiguate terms (e.g. tell a product name from a common word); do NOT translate the title itself or mention it.`);
  }

  lines.push(`Rules:`);
  // Shared tone + proper-noun + preserve rules (both modes).
  lines.push(`- Produce natural, fluent ${targetLang} the way a native speaker would actually say it; convey the meaning rather than translating word-for-word.`);
  // Script fidelity: LLMs sometimes leak the wrong Han script (e.g. Simplified
  // chars when asked for Traditional). State the script as a hard rule.
  if (/traditional/i.test(targetLang)) {
    lines.push(`- Write ENTIRELY in Traditional Chinese (繁體中文, as used in Taiwan). NEVER output Simplified Chinese characters (简体字) — every single character must be Traditional.`);
  } else if (/simplified/i.test(targetLang)) {
    lines.push(`- Write ENTIRELY in Simplified Chinese (简体字). NEVER output Traditional Chinese characters (繁體字) — every single character must be Simplified.`);
  }
  if (prose) {
    lines.push(`- Produce fluent, idiomatic ${targetLang} as a native writer would phrase it, while keeping each numbered element's meaning and staying aligned 1:1.`);
  }
  lines.push(`- Get proper nouns right: keep brand/product/person names accurate, and render well-known film, show, song and book titles using their official ${targetLang} name when one exists (otherwise keep the original).`);
  if (!prose) {
    // Subtitle-only register (wording unchanged from the original prompt).
    lines.push(`- Input often comes from speech-to-text, so it may lack punctuation or contain small recognition errors — infer the intended meaning and translate that.`);
    lines.push(`- Keep it concise and readable as an on-screen subtitle.`);
  }
  lines.push(`- Preserve @mentions, #hashtags, URLs and code verbatim.`);

  // Hardened 1:1 alignment contract (both modes).
  lines.push(`- You will receive a JSON object {"sentences": [...]}. Translate EACH element independently and in order.`);
  lines.push(`- Output array length MUST EXACTLY equal input array length. Do NOT merge, split, reorder, add, or drop any element.`);
  lines.push(`- If an element is impossible to translate, output the original element unchanged at that index — never omit it.`);
  lines.push(`- Return ONLY {"t": [...]} with the same number of items, no extra text.`);

  return lines.join('\n');
}

// Robustly pull a string[] of length n out of a model's JSON-ish response.
export function coerceTranslations(rawText: string, n: number): string[] {
  const json = extractJson(rawText);
  let arr: unknown;
  if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    arr = obj.t ?? obj.translations ?? obj.result ?? obj.results ?? (Array.isArray(json) ? json : undefined);
  }
  if (Array.isArray(arr)) {
    const list = arr.map((x) => (typeof x === 'string' ? x : String(x ?? '')));
    if (list.length === n) return list;
    // A merged or split sentence shifts every later line onto the wrong source.
    // Padding/truncating used to hide that and the shifted result got cached.
    // Treat it as unusable so the batch is finished by the free engine instead.
    throw new Error(`Could not parse translations: got ${list.length} lines for ${n} sentences`);
  }
  throw new Error('Could not parse translations from provider response');
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(trimmed); } catch { /* fall through */ }
  const start = trimmed.indexOf('{');
  const startArr = trimmed.indexOf('[');
  const from = start === -1 ? startArr : startArr === -1 ? start : Math.min(start, startArr);
  if (from === -1) return undefined;
  const end = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
  if (end <= from) return undefined;
  try { return JSON.parse(trimmed.slice(from, end + 1)); } catch { return undefined; }
}
