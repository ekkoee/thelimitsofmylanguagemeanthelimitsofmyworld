# Hand-off: review of 1.5.10 and fixes in 1.5.11

Branch: `fix/review-1.5.11` (based on `cursor/x-video-subs-6bd6`, which was the
newest source on GitHub at 1.5.8). The first commit ports the shipped 1.5.10
changes into source; the build now matches the shipped 1.5.10 except for
cosmetic bundler output.

## Done in 1.5.11 (one commit per item, tests in `scripts/`)

| # | Fix | Test |
|---|-----|------|
| 1 | Removed the community idiom rewrite (corrupted literal sentences on the free engine) | `node scripts/paraphrase-test.mjs` |
| 2 | Glossary: everyday words (llama, palm, clip, rag…) only on AI pages and only capitalised | `node scripts/glossary-offline-test.mjs` |
| 3 | Cache bounded (prune >30 MB), `unlimitedStorage`, 64-bit keys | `node scripts/cache-test.mjs` |
| 4 | LLM line-count mismatch → free engine; blank line → only that request; fallback cached under free key | `node scripts/llm-batcher-test.mjs` |
| 5 | Timeouts on every outbound fetch (`fetchWithTimeout` in `src/providers/base.ts`) | `node scripts/llm-batcher-test.mjs` |
| 6 | Gemini image chain 3.1-flash-lite → 3.5-flash-lite → 2.5-flash-lite; no `temperature` | `node scripts/quota-router-test.mjs`, `node scripts/gemini-thinking-test.mjs` |

`page-independent-test` and `selection-test` need live network / a headless
browser and failed before these changes too.

Manual check before release: load `dist/` unpacked, translate one X thread and
one article with Google and with Gemini, right-click translate one image with
Gemini on, and confirm the options page still saves the Gemini key.

## Still open (from the 1.5.10 review), in priority order

7. **X video perf**: `src/content/x-video.ts` `tick()` runs every frame for every
   `<video>` in the DOM (incl. paused / off-screen): `idOf`, `cuesFromTextTrack`,
   `nativeCaptionNodes` ×2, `ccState`, `controlOverlap`. `cuesFor` runs before the
   `cc === false` early return. Make it event-driven (IntersectionObserver +
   play/pause + `cuechange`), cache id/cues per bound video, scan native captions ≤4 Hz.
8. **alt-a-global.js (224 KB) in every frame of every site** at `document_start`;
   `watchTransSurfaces` observes the whole DOM on every page. Split into a small
   bootstrap (Alt+A, selection, image menu) and inject `universal-inject.js` on demand.
9. **Alt+A reaches every iframe**: `chrome.tabs.sendMessage(tab.id, …)` in
   `service-worker.ts` `handleAltA` and `popup.ts` → pass `{ frameId: 0 }`.
10. **Option+A on macOS types å / ą** — `isAltA` blocks it everywhere and does not
    skip editable targets. Skip inputs/contenteditable; add `"mac": "Alt+Shift+A"`.
11. **AUTO_SITE regex** (`service-worker.ts`, `popup.ts`, `alt-a-global.ts`) matches
    music.youtube.com / old.reddit.com / m.youtube.com, where `content.js` is not
    injected → Alt+A and the popup button do nothing there. Match the manifest hosts exactly.
12. **YouTube**: cue token is `videoId:length` → switching to an auto-translated
    track (same count) is ignored. `TrackCaptions.trans` and x-video `translated`
    are not cleared when the target language changes.
13. **Selection card closes when scrolled inside** — `onScroll` (window, capture) should ignore events from inside `.ibt-sel-card`.
14. **Error text blames Gemini for Google/Microsoft failures** (`core/errors.ts`), and shows raw `IBT_ECHO` / `Google unparseable`.
15. Popup shows 「只顯示譯文」 on X/Netflix when `viewMode` is unset, but `xVideoView('')` is `'both'`.
16. Image overlay leaks: `DOMNodeRemoved` (removed from Chrome) never fires; scroll and mouseup listeners are never removed.
17. Image translation forces Traditional Chinese regardless of target language.
18. Toast says 「再按 Alt+A 關閉」 but a second press cycles views.
19. `onUrlChange` patches `history.pushState` in the isolated world, which the page never calls; use `navigation.addEventListener('navigatesuccess', …)`.

Smaller: X tweet signature is text length only; `collectArticleLeaves` is O(n²)
every 300 ms; alt-a-global `message` listener should require `e.source === window`;
Netflix hides only the last cue box; offscreen Tesseract worker never closes;
Gemini output gets no `toTraditional` safety net; ja/ko targets use the TC font stack.
