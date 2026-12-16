import { renderTranslationAfter } from './engine';
import { SELECTORS, insideXVideo, queryFirst } from './selectors';
import { isProcessed, markProcessed } from '../utils/dom';
import { hasTranslatableText, isAlreadyTargetLang } from '../core/segmentation';
import { Settings } from '../core/types';
import { el } from '../utils/dom';

// X / Twitter. A tweet's text lives in one [data-testid="tweetText"], but the
// line breaks inside it can be <br> elements (often nested) OR '\n' inside text
// nodes. We walk the WHOLE subtree and split it into PARAGRAPHS (a blank line
// separates them; a single break is a soft wrap that stays in one paragraph),
// then insert each paragraph's translation right after it. Translating a whole
// paragraph keeps context (a sentence soft-wrapped across two lines is sent as
// one); the endpoint still returns per-sentence pairs, so sentence-level
// "original / Chinese" interleaving is preserved. The original stays intact.
//
// "Only-Chinese" view can't CSS-hide the interleaved original (text nodes aren't
// selectable), so it's handled with a scoped zh-view rule in bilingual.css that
// collapses the tweet's own text while keeping our .ibt-block lines visible.
//
// Articles (X long-form): title + rich-text body live OUTSIDE tweetText, so they
// get a separate prose pass scoped to the article reader / primary column.

const SPLIT = 'data-ibt-split';
// X Articles render paragraphs as <div> (not <p>), so we include div and rely on
// innermost-leaf + skip filtering. Skips cover UI chrome, links, the engagement
// bar, timestamps, comments (tweetText) and our own output.
const ARTICLE_LEAF = 'h1,h2,h3,h4,p,li,blockquote,div';
// NOTE: skip only TRULY editable areas. X Articles render in a read-only Draft.js
// editor with contenteditable="false" — a bare [contenteditable] selector would
// (wrongly) match that and skip the whole article body.
const ARTICLE_SKIP = 'script,style,noscript,nav,aside,header,button,textarea,a,time,[role="group"],[contenteditable="true"],[data-testid="tweetText"],.ibt-block';

interface Line { anchor: Node; text: string }

function isIbt(n: Node): boolean {
  return n.nodeType === 1 && (((n as Element).className as any)?.toString?.() || '').startsWith('ibt-');
}

// The tweet's ORIGINAL text only (excludes our inserted blocks). Used as a change
// signature: when a long tweet is expanded via "Show more", X re-renders it with
// more text → the length changes → we re-translate the now-full tweet.
function origText(tt: HTMLElement): string {
  let s = '';
  const tw = document.createTreeWalker(tt, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 1) return isIbt(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let c: Node | null;
  while ((c = tw.nextNode())) s += c.nodeValue || '';
  return s.replace(/\s+/g, ' ').trim();
}

// Drop the translation blocks we previously inserted for this tweet (inside it
// and the trailing sibling), plus our markers, before re-translating.
function clearTweetBlocks(tt: HTMLElement): void {
  tt.querySelectorAll('.ibt-block').forEach((b) => b.remove());
  let sib = tt.nextElementSibling;
  while (sib && sib.classList.contains('ibt-block')) {
    const next = sib.nextElementSibling;
    sib.remove();
    sib = next;
  }
  tt.classList.remove('ibt-orig-src');
  tt.querySelectorAll('.ibt-orig-src').forEach((e) => e.classList.remove('ibt-orig-src'));
  dropShowMore(tt);
}

// We split X's own text nodes at line breaks so a translation can sit under each line. X is a React
// app and keeps a reference to the ORIGINAL text node. When it later rewrites that node (a long post
// growing from its truncated preview to the full text, an edit, ...) React writes the whole new text
// into the first fragment and the fragments we split off are left behind after it, so the tail of the
// tweet shows up twice, joined by a single line break. Remember the fragments we created and drop them
// as soon as the page touches the node they were split from.
interface SplitRec { tt: HTMLElement; node: Text; created: Text[]; value: string }
type SplitHost = HTMLElement & { __ibtSplits?: SplitRec[] };
type SplitText = Text & { __ibtRec?: SplitRec };

function healSplits(tt: HTMLElement): void {
  const host = tt as SplitHost;
  const recs = host.__ibtSplits;
  if (!recs || !recs.length) return;
  host.__ibtSplits = recs.filter((r) => {
    if (r.node.isConnected && r.node.nodeValue === r.value) return true;
    for (const n of r.created) n.remove();
    (r.node as SplitText).__ibtRec = undefined;
    return false;
  });
}

let splitWatcher: MutationObserver | null = null;
function ensureSplitWatcher(): void {
  if (splitWatcher || !document.body) return;
  splitWatcher = new MutationObserver((muts) => {
    for (const m of muts) {
      const rec = (m.target as SplitText).__ibtRec;
      if (rec && rec.node === m.target && m.target.nodeValue !== rec.value) healSplits(rec.tt);
    }
  });
  splitWatcher.observe(document.body, { characterData: true, subtree: true });
}

// X「顯示更多」：原本夾在原文結尾。只留一個替身，接在最後一句譯文後面；原連結只用
// CSS 隱藏、不動 DOM，點擊時由替身轉發給它，所以不會破壞 X 自己的渲染。
const SHOW_MORE_LABELS = 'show more|show more posts?|顯示更多|显示更多|もっと見る|もっと表示|더 ?보기|mostrar m[aá]s|mostrar mais|afficher plus|voir plus|mehr anzeigen|mostra altro|показать ещ[её]|daha fazla g[oö]ster|عرض المزيد|meer tonen|poka[zż] wi[eę]cej|tampilkan lebih banyak|hi[eể]n th[iị] th[eê]m|แสดงเพิ่มเติม';
const SHOW_MORE_ONLY_RE = new RegExp('^(?:…|\\.{3})?\\s*(?:' + SHOW_MORE_LABELS + ')\\s*$', 'i');
const SHOW_MORE_TAIL_RE = new RegExp('\\s*(?:…|\\.{3})?\\s*(?:' + SHOW_MORE_LABELS + ')\\s*$', 'i');

interface ShowMore { proxy: HTMLElement }
type ShowMoreHost = HTMLElement & { __ibtShowMore?: ShowMore };
type ProxyEl = HTMLElement & { __ibtOwner?: HTMLElement };

function findShowMore(tt: HTMLElement): HTMLElement | null {
  for (const n of tt.querySelectorAll<HTMLElement>('*')) {
    if (n.closest('.ibt-block')) continue;
    if (SHOW_MORE_ONLY_RE.test((n.textContent || '').trim())) return n;
  }
  return null;
}

function dropShowMore(tt: HTMLElement): void {
  const sm = (tt as ShowMoreHost).__ibtShowMore;
  if (sm) sm.proxy.remove();
  (tt as ShowMoreHost).__ibtShowMore = undefined;
  tt.querySelectorAll('.ibt-showmore-src').forEach((e) => e.classList.remove('ibt-showmore-src'));
}

function makeShowMoreProxy(tt: HTMLElement, src: HTMLElement): HTMLElement {
  const label = (src.textContent || '').trim().replace(/^(?:…|\.{3})\s*/, '');
  const proxy = el('a', 'ibt-showmore', label) as ProxyEl;
  proxy.setAttribute('role', 'link');
  proxy.tabIndex = 0;
  proxy.__ibtOwner = tt;
  try { proxy.style.color = getComputedStyle(src).color; } catch { /* ignore */ }
  const go = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const hit = findShowMore(tt);
    if (!hit) return;
    const clickable = 'a, button, [role="button"], [role="link"]';
    const target = (hit.matches(clickable) ? hit : hit.querySelector<HTMLElement>(clickable) || hit);
    target.click();
  };
  proxy.addEventListener('click', go);
  proxy.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  return proxy;
}

function placeShowMore(tt: HTMLElement, proxy: HTMLElement): void {
  let last: Element | null = null;
  for (let sib = tt.nextElementSibling; sib && sib.classList.contains('ibt-block'); sib = sib.nextElementSibling) last = sib;
  const inner = tt.querySelectorAll('.ibt-block');
  const block = last || inner[inner.length - 1] || null;
  const trans = block ? block.querySelectorAll('.ibt-trans') : [];
  const target = trans.length ? trans[trans.length - 1] : null;
  if (target) {
    if (proxy.parentNode !== target || target.lastElementChild !== proxy) {
      proxy.classList.remove('ibt-showmore-solo');
      target.appendChild(proxy);
    }
    return;
  }
  const ref = last || tt;
  if (proxy.parentNode !== ref.parentNode || ref.nextElementSibling !== proxy) {
    proxy.classList.add('ibt-showmore-solo');
    ref.parentNode?.insertBefore(proxy, ref.nextSibling);
  }
}

function syncShowMore(tt: HTMLElement): void {
  const src = findShowMore(tt);
  let sm = (tt as ShowMoreHost).__ibtShowMore;
  if (!src) {
    if (sm) dropShowMore(tt);
    return;
  }
  if (!sm) {
    const translated = tt.getAttribute(SPLIT) && (tt.nextElementSibling?.classList.contains('ibt-block') || tt.querySelector('.ibt-block'));
    if (!translated) return;
    document.querySelectorAll<ProxyEl>('.ibt-showmore').forEach((p) => {
      if (!p.__ibtOwner?.isConnected) p.remove();
    });
    sm = { proxy: makeShowMoreProxy(tt, src) };
    (tt as ShowMoreHost).__ibtShowMore = sm;
  }
  if (!src.classList.contains('ibt-showmore-src')) src.classList.add('ibt-showmore-src');
  placeShowMore(tt, sm.proxy);
}

// Split a tweet into PARAGRAPHS (not single lines), so each block keeps its
// context when sent to translate. A single break (one <br> or one '\n') is a
// SOFT wrap → same paragraph; a blank line (<br><br>, '\n\n', or a mix of
// consecutive breaks) is a paragraph boundary. Each returned Line is one whole
// paragraph; the Google endpoint still returns per-sentence [zh, src] pairs, so
// fillPairs keeps sentence-level interleaving WITHIN the paragraph.
function splitParagraphs(tt: HTMLElement, targetLang: string): Line[] {
  // Phase 1: build the sequence of PHYSICAL lines (same break logic as before),
  // but KEEP empty lines — they're what marks a paragraph boundary. Each line
  // records the anchor of its terminating break: the <br>, the text node ending
  // in '\n', or tt for the trailing line.
  interface Phys { text: string; anchor: Node }
  const phys: Phys[] = [];
  let buf = '';
  const pushLine = (anchor: Node) => {
    phys.push({ text: buf.replace(/\s+/g, ' ').trim(), anchor });
    buf = '';
  };

  // Snapshot text nodes + <br> in document order (we'll split text nodes after).
  const items: Node[] = [];
  const tw = document.createTreeWalker(tt, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 1) {
        if (isIbt(n)) return NodeFilter.FILTER_REJECT;            // skip our own nodes
        if (n !== tt && SHOW_MORE_ONLY_RE.test((n.textContent || '').trim())) return NodeFilter.FILTER_REJECT;
        // X's own translation, or a previous Chinese block, is already readable.
        if (n !== tt) {
          const own = ((n as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
          if (own.length >= 12 && isAlreadyTargetLang(own, targetLang)) return NodeFilter.FILTER_REJECT;
        }
        return n.nodeName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;                            // text node
    },
  });
  let c: Node | null;
  while ((c = tw.nextNode())) items.push(c);

  const recs = ((tt as SplitHost).__ibtSplits ??= []);
  for (const node of items) {
    if (node.nodeName === 'BR') { pushLine(node); continue; }
    let tn = node as Text;
    let val = tn.nodeValue || '';
    let nl = val.indexOf('\n');
    let rec: SplitRec | null = null;
    while (nl !== -1) {
      buf += val.slice(0, nl);
      if (nl + 1 >= val.length) {          // '\n' is the last char → no split needed
        pushLine(tn);
        val = '';
        break;
      }
      const rest = tn.splitText(nl + 1);   // tn now ends with the '\n'
      if (!rec) {
        rec = { tt, node: tn, created: [], value: '' };
        recs.push(rec);
        (tn as SplitText).__ibtRec = rec;
      }
      rec.created.push(rest);
      pushLine(tn);
      tn = rest; val = rest.nodeValue || ''; nl = val.indexOf('\n');
    }
    buf += val;
    if (rec) rec.value = (node as Text).nodeValue || '';
  }
  pushLine(tt); // trailing physical line → maps to after the whole tweet text

  // Phase 2: coalesce runs of non-empty physical lines into one paragraph; a
  // blank line flushes the current paragraph. The paragraph's anchor is its
  // LAST non-empty line's anchor → its translation lands after the paragraph's
  // last line of text, before the blank line. Consecutive blanks collapse into
  // one boundary (an empty pbuf flush is a no-op), so no empty paragraphs.
  //
  // List items are the exception: a physical line that starts a numbered /
  // bulleted item ("1. ", "2) ", "- ", "• "…) becomes its OWN unit with its own
  // anchor, so its translation is inserted right after the item instead of
  // being crammed together with the whole list below. Items are short and
  // self-contained, so this costs no extra LLM calls (the batcher merges them).
  const LIST_ITEM_RE = /^(?:\d{1,3}(?:[.)]\s+|、)|[-•*·]\s+)/;
  const out: Line[] = [];
  let pbuf: string[] = [];
  let panchor: Node | null = null;
  const flushPara = () => {
    if (pbuf.length && panchor) {
      const text = pbuf.join(' ').replace(/\s+/g, ' ').trim();
      if (text) out.push({ anchor: panchor, text });
    }
    pbuf = [];
    panchor = null;
  };
  for (const p of phys) {
    if (p.text) {
      if (LIST_ITEM_RE.test(p.text)) {
        flushPara();
        out.push({ anchor: p.anchor, text: p.text });
      } else {
        pbuf.push(p.text); panchor = p.anchor;
      }
    }
    else flushPara();
  }
  flushPara();
  return out;
}

// Viewport gating for X: observe the tweetText element (anchors can be Text/BR nodes,
// which IntersectionObserver cannot observe) and run its translation jobs on first sight.
type JobbedElement = HTMLElement & { __ibtJobs?: (() => void)[] };
const xIO = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    xIO.unobserve(e.target);
    const el = e.target as JobbedElement;
    const jobs = el.__ibtJobs;
    el.__ibtJobs = undefined;
    if (jobs) for (const j of jobs) j();
  }
}, { rootMargin: '500px 0px 1000px 0px' });

function deferX(tt: HTMLElement, s: Settings, job: () => void): void {
  if (!s.translateOnVisible) {
    job();
    return;
  }
  const el = tt as JobbedElement;
  (el.__ibtJobs ??= []).push(job);
  xIO.observe(tt);
}

export function scanTwitter(s: Settings): void {
  if (!s.enabled || !s.sites.x) return;
  ensureSplitWatcher();

  // 1) Tweets / replies / quotes — interleave a translation after each line.
  for (const node of queryFirst(SELECTORS.x.text)) {
    const tt = node as HTMLElement;
    if (insideXVideo(tt)) continue;
    if (tt.closest('a, button, [role="group"], [contenteditable="true"], .ibt-block')) continue;
    healSplits(tt);
    // A Chinese tweet is left COMPLETELY alone — judged as a whole tweet, not per
    // paragraph, so its FTX.com / kyc / @mentions are never "translated", and its
    // text nodes are never even split. (Simplified tweets aren't converted either.)
    if (isAlreadyTargetLang(origText(tt), s.targetLangCode)) continue;
    // Signature = length of the tweet's ORIGINAL text. When a long tweet is
    // expanded via "Show more", X re-renders it with more text → signature
    // changes → we drop the stale blocks and re-translate the now-full tweet.
    const sig = String(origText(tt).length);
    if (tt.getAttribute(SPLIT) === sig) {
      syncShowMore(tt);
      continue;
    }
    clearTweetBlocks(tt);
    (tt as JobbedElement).__ibtJobs = [];
    tt.setAttribute(SPLIT, sig);
    try {
      const lines = splitParagraphs(tt, s.targetLangCode);
      if (lines.length <= 1) {
        const text = (lines.length === 1 ? lines[0].text : tt.innerText?.trim() ?? '').replace(SHOW_MORE_TAIL_RE, '').trim();
        if (text && hasTranslatableText(text) && !isAlreadyTargetLang(text, s.targetLangCode)) deferX(tt, s, () => renderTranslationAfter(tt, text));
      } else {
        for (const ln of lines) {
          const lt = ln.text.replace(SHOW_MORE_TAIL_RE, '').trim();
          if (!lt || !hasTranslatableText(lt) || isAlreadyTargetLang(lt, s.targetLangCode)) continue; // nothing to translate / already Chinese → skip
          deferX(tt, s, () => renderTranslationAfter(ln.anchor, lt));
        }
      }
      syncShowMore(tt);
    } catch (err) {
      // never let a DOM quirk break the page; leave this tweet untranslated and retry next scan
      console.warn('[IBT] X scan failed', err);
      tt.removeAttribute(SPLIT);
    }
  }

  // 2) X Articles (long-form) — title + body live OUTSIDE tweetText.
  const scope = findArticleScope();
  if (scope) {
    const leaves = collectArticleLeaves(scope);
    // Only act on a REAL article: needs a couple of substantial prose blocks.
    // Guards against translating UI on ordinary pages (X has nav <h1>s too).
    const substantial = leaves.filter((e) => (e.innerText || '').trim().length >= 40);
    if (substantial.length >= 2) {
      for (const leaf of leaves) {
        const text = leaf.innerText?.trim() ?? '';
        if (!text || isAlreadyTargetLang(text, s.targetLangCode)) continue; // skip empty / already-Chinese
        markProcessed(leaf);
        renderTranslationAfter(leaf, text);
      }
    }
  }

  // 3) Profile bios.
  for (const node of queryFirst(SELECTORS.x.bio)) {
    const b = node as HTMLElement;
    if (insideXVideo(b) || isProcessed(b)) continue;
    if (b.closest('article, a, button, [role="group"], [contenteditable="true"], .ibt-block')) continue;
    const text = b.innerText?.trim() ?? '';
    if (!text || isAlreadyTargetLang(text, s.targetLangCode)) continue; // skip empty / already-Chinese
    markProcessed(b);
    renderTranslationAfter(b, text);
  }
}

// Find the X Article content region, if this page is one. We don't rely on a
// specific (and unstable) testid: an Article shows a big <h1> title that normal
// tweets never have, so we locate that title and scope to the <article> it sits
// in. Explicit reader testids are tried first as a fast path.
function findArticleScope(): HTMLElement | null {
  const reader = queryFirst(SELECTORS.x.article)[0] as HTMLElement | undefined;
  if (reader) return reader;
  const col = (queryFirst(SELECTORS.x.primaryColumn)[0] as HTMLElement) || document.body;
  // A real article title is long; X's nav/page <h1>s ("Post", "Home") are short.
  const h1 = Array.from(col.querySelectorAll<HTMLElement>('h1')).find(
    (h) => !h.closest('[data-testid="tweetText"]') && !h.closest('.ibt-block') && (h.innerText || '').trim().length >= 12,
  );
  // Require the title to live inside an <article> (the post container). If not,
  // skip rather than risk scanning page chrome.
  return h1 ? (h1.closest('article') as HTMLElement | null) : null;
}

// Innermost prose blocks within an article region (title + paragraphs + bullets),
// skipping tweets and UI chrome. De-dupes nesting like the universal scanner.
function collectArticleLeaves(root: HTMLElement): HTMLElement[] {
  const matches = Array.from(root.querySelectorAll<HTMLElement>(ARTICLE_LEAF));
  // STRUCTURAL leaves: contain no other matched element. Computed against ALL
  // matches (including already-processed paragraphs and our own inserted divs),
  // so once a paragraph is processed we don't "climb" to its now-childless
  // ancestor and re-translate it — that was an infinite tree-walking loop.
  const leaves = matches.filter((c) => !matches.some((o) => o !== c && c.contains(o)));
  return leaves.filter((e) => {
    if (isProcessed(e) || insideXVideo(e) || e.closest(ARTICLE_SKIP)) return false;
    const t = e.innerText?.trim() ?? '';
    return !!t && t.length >= 2;
  });
}
