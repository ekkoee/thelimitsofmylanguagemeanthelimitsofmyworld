// Unit tests for the LLM request batcher (src/core/llm-batcher.ts).
// Run: node scripts/llm-batcher-test.mjs  (bundles the module with esbuild)
import { execSync } from 'node:child_process';

execSync(
  'npx esbuild src/core/llm-batcher.ts --bundle --platform=node --format=esm --outfile=/tmp/llm-batcher.test.mjs --log-level=error',
  { cwd: new URL('..', import.meta.url).pathname, stdio: 'inherit' },
);
const { LlmBatcher, isQuotaError, FREE_FALLBACK } = await import('/tmp/llm-batcher.test.mjs');
execSync(
  'npx esbuild src/providers/base.ts --bundle --platform=node --format=esm --outfile=/tmp/base.test.mjs --log-level=error',
  { cwd: new URL('..', import.meta.url).pathname, stdio: 'inherit' },
);
const { coerceTranslations, fetchWithTimeout } = await import('/tmp/base.test.mjs');

let failures = 0;
function check(name, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  if (!cond) failures++;
}

// --- isQuotaError ---
check('429 detected', isQuotaError(new Error('Gemini 429: quota exceeded')));
check('403 detected', isQuotaError(new Error('HTTP 403')));
check('RESOURCE_EXHAUSTED detected', isQuotaError(new Error('RESOURCE_EXHAUSTED')));
check('rate limit text detected', isQuotaError(new Error('Rate limit reached')));
check('bad key NOT quota', !isQuotaError(new Error('NO_API_KEY: set your Gemini key')));
check('generic error NOT quota', !isQuotaError(new Error('network timeout')));

function makeSettings() {
  return {
    provider: 'gemini', model: 'gemini-3.5-flash-lite',
    targetLang: 'Traditional Chinese', targetLangCode: 'zh-TW',
    sourceLang: 'auto', apiKeys: {},
  };
}
function makeProvider(log) {
  return {
    id: 'gemini',
    translate: async (input) => {
      log.push([...input.sentences]);
      return input.sentences.map((s) => `ZH:${s}`);
    },
  };
}

// --- burst of 5 blocks → 1 provider call, results fanned out ---
{
  const log = [];
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(), onBatchFallback: async () => { throw new Error('no fallback'); } },
    { windowMs: 30 },
  );
  const settings = makeSettings();
  const provider = makeProvider(log);
  const texts = ['Hello world.', 'Second tweet here.', 'Third one.', 'Fourth.', 'Fifth tweet.'];
  const results = await Promise.all(texts.map((t) =>
    batcher.submit({ text: t, settings, provider, mode: 'prose', pageTitle: 'Test' })));
  check('burst coalesced into 1 request', log.length === 1);
  check('all sentences in one call', log[0]?.length === 5);
  check('fan-out aligned', results.every((pairs, i) => pairs[0]?.t === `ZH:${texts[i]}`));
  check('originals preserved', results.every((pairs, i) => pairs[0]?.o === texts[i]));
}

// --- different modes don't mix ---
{
  const log = [];
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(), onBatchFallback: async () => { throw new Error('no fallback'); } },
    { windowMs: 30 },
  );
  const settings = makeSettings();
  const provider = makeProvider(log);
  const [a, b] = await Promise.all([
    batcher.submit({ text: 'Prose text.', settings, provider, mode: 'prose' }),
    batcher.submit({ text: 'Subtitle text.', settings, provider, mode: 'subtitle' }),
  ]);
  check('different modes → 2 requests', log.length === 2);
  check('mode groups correct', a[0].t === 'ZH:Prose text.' && b[0].t === 'ZH:Subtitle text.');
}

// --- quota error → onBatchFallback fallback, no manual retry ---
{
  const log = [];
  const batcher = new LlmBatcher(
    {
      pace: async () => {},
      run: (fn) => fn(),
      onBatchFallback: async (reqs) => {
        log.push(reqs.length);
        return reqs.map((r) => [{ o: r.text, t: `FREE:${r.text}` }]);
      },
    },
    { windowMs: 30 },
  );
  const settings = makeSettings();
  const badProvider = { id: 'gemini', translate: async () => { throw new Error('Gemini 429: quota exceeded'); } };
  const results = await Promise.all([
    batcher.submit({ text: 'One.', settings, provider: badProvider, mode: 'prose' }),
    batcher.submit({ text: 'Two.', settings, provider: badProvider, mode: 'prose' }),
  ]);
  check('quota → fallback invoked once', log.length === 1 && log[0] === 2);
  check('fallback results delivered', results[0][0].t === 'FREE:One.' && results[1][0].t === 'FREE:Two.');
}

// --- non-quota error → rejects (surfaces retry button as before) ---
{
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(), onBatchFallback: async () => { throw new Error('no fallback'); } },
    { windowMs: 30 },
  );
  const settings = makeSettings();
  const badProvider = { id: 'gemini', translate: async () => { throw new Error('NO_API_KEY: nope'); } };
  let rejected = false;
  try {
    await batcher.submit({ text: 'One.', settings, provider: badProvider, mode: 'prose' });
  } catch (e) {
    rejected = /NO_API_KEY/.test(String(e?.message ?? e));
  }
  check('non-quota error rejects', rejected);
}

// --- unusable LLM response (malformed JSON) → fallback, no retry button ---
{
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(), onBatchFallback: async (reqs) => {
      return reqs.map((r) => [{ o: r.text, t: 'FREE:' + r.text }]);
    } },
    { windowMs: 30 },
  );
  const settings = makeSettings();
  const badProvider = { id: 'gemini', translate: async () => { throw new Error('Could not parse translations from provider response'); } };
  const results = await batcher.submit({ text: 'Hello.', settings, provider: badProvider, mode: 'prose' });
  check('parse error → fallback invoked', results[0].t === 'FREE:Hello.');
}

// --- empty text resolves immediately, no provider call ---
{
  const log = [];
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(), onBatchFallback: async () => { throw new Error('no fallback'); } },
    { windowMs: 30 },
  );
  const out = await batcher.submit({ text: '   ', settings: makeSettings(), provider: makeProvider(log), mode: 'prose' });
  check('empty → [] without request', Array.isArray(out) && out.length === 0 && log.length === 0);
}

// --- 1.5.11: wrong line count is unusable, never padded or truncated ---
{
  let threw = '';
  try { coerceTranslations(JSON.stringify({ t: ['a', 'b'] }), 3); } catch (e) { threw = String(e.message); }
  check('short array rejected', /could not parse translations/i.test(threw));
  threw = '';
  try { coerceTranslations(JSON.stringify({ t: ['a', 'b', 'c', 'd'] }), 3); } catch (e) { threw = String(e.message); }
  check('long array rejected', /could not parse translations/i.test(threw));
  check('exact array accepted', coerceTranslations(JSON.stringify({ t: ['a', 'b'] }), 2).join() === 'a,b');
}

// --- 1.5.11: misaligned LLM reply → whole batch via free engine, marked as fallback ---
{
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(),
      onBatchFallback: async (reqs, sents) => sents.map((ss) => ss.map((o) => ({ o, t: `FREE:${o}` }))) },
    { windowMs: 30 },
  );
  const provider = { id: 'gemini', translate: async (input) => coerceTranslations(JSON.stringify({ t: input.sentences.slice(1) }), input.sentences.length) };
  const [a, b] = await Promise.all([
    batcher.submit({ text: 'First tweet.', settings: makeSettings(), provider, mode: 'prose' }),
    batcher.submit({ text: 'Second tweet.', settings: makeSettings(), provider, mode: 'prose' }),
  ]);
  check('misaligned → free engine', a[0].t === 'FREE:First tweet.' && b[0].t === 'FREE:Second tweet.');
  check('fallback results are marked', FREE_FALLBACK.has(a) && FREE_FALLBACK.has(b));
}

// --- 1.5.11: one blank line → only that request falls back ---
{
  const fellBack = [];
  const batcher = new LlmBatcher(
    { pace: async () => {}, run: (fn) => fn(),
      onBatchFallback: async (reqs, sents) => { fellBack.push(...reqs.map((r) => r.text)); return sents.map((ss) => ss.map((o) => ({ o, t: `FREE:${o}` }))); } },
    { windowMs: 30 },
  );
  const provider = { id: 'gemini', translate: async (input) => input.sentences.map((s) => (s.startsWith('Blank') ? '' : `ZH:${s}`)) };
  const [ok, blank] = await Promise.all([
    batcher.submit({ text: 'Good tweet.', settings: makeSettings(), provider, mode: 'prose' }),
    batcher.submit({ text: 'Blank tweet.', settings: makeSettings(), provider, mode: 'prose' }),
  ]);
  check('complete request keeps LLM result', ok[0].t === 'ZH:Good tweet.' && !FREE_FALLBACK.has(ok));
  check('blank request re-done by free engine', blank[0].t === 'FREE:Blank tweet.' && fellBack.join() === 'Blank tweet.');
}

// --- 1.5.11: hung request times out with a fallback-able error ---
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const t0 = Date.now();
  let msg = '';
  try { await fetchWithTimeout('https://generativelanguage.googleapis.com/x', {}, 200); } catch (e) { msg = String(e.message); }
  globalThis.fetch = realFetch;
  check('timeout fires', /timeout after/.test(msg) && Date.now() - t0 < 2000);
}

console.log(failures ? `${failures} FAILURES` : 'all batcher tests passed');
process.exit(failures ? 1 : 0);
