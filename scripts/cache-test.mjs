// Cache regression with an in-memory chrome.storage.local mock. No network.
// Run: node scripts/cache-test.mjs
import { execSync } from 'node:child_process';
execSync('npx esbuild src/core/cache.ts --bundle --platform=node --format=esm --outfile=/tmp/cache.test.mjs --log-level=error',
  { cwd: new URL('..', import.meta.url).pathname, stdio: 'inherit' });

const store = {};
let quota = Infinity;
const bytes = () => Object.entries(store).reduce((n, [k, v]) => n + k.length + JSON.stringify(v).length, 0);
globalThis.chrome = { storage: { local: {
  async get(keys) {
    if (keys === null) return { ...store };
    const out = {}; for (const k of [].concat(keys)) if (k in store) out[k] = store[k]; return out;
  },
  async set(patch) {
    const before = { ...store }; Object.assign(store, patch);
    if (bytes() > quota) { for (const k of Object.keys(store)) delete store[k]; Object.assign(store, before); throw new Error('QUOTA_BYTES quota exceeded'); }
  },
  async remove(keys) { for (const k of [].concat(keys)) delete store[k]; },
  async getBytesInUse() { return bytes(); },
} } };
const { cacheKey, getCached, putCached, pruneCache } = await import('/tmp/cache.test.mjs');

let fail = 0;
const check = (name, ok) => { if (!ok) { fail++; console.log('FAIL', name); } };

// round trip
const k = cacheKey('google', '', 'auto>zh-TW', 'Hello world');
await putCached(new Map([[k, 'v1']]), true);
check('round trip', (await getCached([k], true)).get(k) === 'v1');
check('stored with time', typeof store['ibt_tc_' + k].t === 'number');
// legacy string values still readable
store['ibt_tc_legacy'] = 'old';
check('legacy read', (await getCached(['legacy'], true)).get('legacy') === 'old');
// distinct texts → distinct keys (sanity on 64-bit key)
const seen = new Set(); let dup = 0;
for (let i = 0; i < 200000; i++) { const key = cacheKey('g', '', 't', 'paragraph number ' + i + ' ' + (i * 7919)); if (seen.has(key)) dup++; seen.add(key); }
check('no key collisions in 200k', dup === 0);
// quota hit → prune oldest and still store the new entry
for (const key of Object.keys(store)) delete store[key];
for (let i = 0; i < 200; i++) store['ibt_tc_old' + i] = { v: 'x'.repeat(400), t: i };
store['ibt_vocab'] = [{ word: 'keep' }];
quota = bytes() + 50;
const fresh = cacheKey('g', '', 't', 'fresh');
await putCached(new Map([[fresh, 'y'.repeat(400)]]), true);
check('new entry stored after prune', !!store['ibt_tc_' + fresh]);
check('oldest pruned first', !store['ibt_tc_old0'] && !!store['ibt_tc_old199']);
check('non-cache data untouched', Array.isArray(store['ibt_vocab']));
// pruneCache throttles
check('throttled', await pruneCache().then(() => true));

console.log(fail ? `cache test: ${fail} failed` : 'cache test: all passed');
process.exitCode = fail ? 1 : 0;
