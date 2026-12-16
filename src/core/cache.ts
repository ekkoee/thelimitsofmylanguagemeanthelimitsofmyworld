// Two-layer translation cache used in the background service worker.
//  - in-memory Map for the current SW lifetime (fast, no quota)
//  - optional chrome.storage.local persistence keyed by content hash
// Keys incorporate provider+model+targetLang so switching models is safe.
//
// 1.5.11:
//  - The key hash is now 64-bit (two independent 32-bit hashes). The old 32-bit
//    djb2 key had a ~25% chance of at least one collision at 50k cached
//    paragraphs, and a collision served another paragraph's translation.
//  - Persisted values carry a write time ({ v, t }) and the cache is pruned
//    oldest-first once it passes MAX_BYTES. Before this it only grew, filled
//    chrome.storage.local, and then vocab saves and the Gemini key write failed
//    because they share the same storage area. The manifest also asks for
//    "unlimitedStorage" now; the budget below keeps the cache bounded anyway.
//  - Legacy string values (pre-1.5.11 keys) are never read again (new hash) and
//    count as the oldest entries, so the first prune removes them.

const mem = new Map<string, string>();
const LOCAL_PREFIX = 'ibt_tc_';
const PRUNED_AT_KEY = 'ibt_tc_meta_pruned_at';
const MAX_MEM = 5000;
const MAX_BYTES = 30 * 1024 * 1024; // start pruning above this
const TARGET_BYTES = 20 * 1024 * 1024; // prune down to this
const PRUNE_EVERY_MS = 12 * 60 * 60 * 1000;

interface Stored { v: string; t: number }

export function cacheKey(provider: string, model: string, target: string, sentence: string): string {
  return `${provider}|${model}|${target}|${hash(sentence)}`;
}

export async function getCached(keys: string[], persist: boolean): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const missing: string[] = [];
  for (const k of keys) {
    if (mem.has(k)) found.set(k, mem.get(k)!);
    else missing.push(k);
  }
  if (persist && missing.length) {
    const localKeys = missing.map((k) => LOCAL_PREFIX + k);
    const got = await chrome.storage.local.get(localKeys);
    for (const k of missing) {
      const raw = got[LOCAL_PREFIX + k] as Stored | string | undefined;
      const v = typeof raw === 'string' ? raw : raw && typeof raw.v === 'string' ? raw.v : undefined;
      if (v !== undefined) {
        found.set(k, v);
        memSet(k, v);
      }
    }
  }
  return found;
}

export async function putCached(entries: Map<string, string>, persist: boolean): Promise<void> {
  const localPatch: Record<string, Stored> = {};
  const t = Date.now();
  for (const [k, v] of entries) {
    memSet(k, v);
    if (persist) localPatch[LOCAL_PREFIX + k] = { v, t };
  }
  if (!persist || !Object.keys(localPatch).length) return;
  try {
    await chrome.storage.local.set(localPatch);
  } catch {
    // Quota: make room once and retry. Never let the cache starve other data.
    try {
      await pruneCache(true);
      await chrome.storage.local.set(localPatch);
    } catch { /* give up on persisting this entry */ }
  }
}

export async function clearPersistentCache(): Promise<void> {
  mem.clear();
  const all = await chrome.storage.local.get(null);
  const toRemove = Object.keys(all).filter((k) => k.startsWith(LOCAL_PREFIX));
  if (toRemove.length) await chrome.storage.local.remove(toRemove);
}

/**
 * Drop the oldest cache entries once the cache passes MAX_BYTES. Cheap when
 * under budget (one getBytesInUse call). Runs at most every 12 h unless forced.
 */
export async function pruneCache(force = false): Promise<void> {
  const now = Date.now();
  if (!force) {
    const meta = await chrome.storage.local.get(PRUNED_AT_KEY);
    if (now - Number(meta[PRUNED_AT_KEY] || 0) < PRUNE_EVERY_MS) return;
  }
  await chrome.storage.local.set({ [PRUNED_AT_KEY]: now });
  const used = await chrome.storage.local.getBytesInUse(null);
  if (!force && used < MAX_BYTES) return;

  const all = await chrome.storage.local.get(null);
  const rows: Array<{ key: string; t: number; size: number }> = [];
  let cacheBytes = 0;
  for (const [key, raw] of Object.entries(all)) {
    if (!key.startsWith(LOCAL_PREFIX) || key === PRUNED_AT_KEY) continue;
    const size = key.length + JSON.stringify(raw).length;
    cacheBytes += size;
    const t = typeof raw === 'object' && raw && typeof (raw as Stored).t === 'number' ? (raw as Stored).t : 0;
    rows.push({ key, t, size });
  }
  const goal = force ? Math.min(TARGET_BYTES, cacheBytes * 0.7) : TARGET_BYTES;
  if (cacheBytes <= goal) return;
  rows.sort((a, b) => a.t - b.t);
  const drop: string[] = [];
  for (const r of rows) {
    if (cacheBytes <= goal) break;
    drop.push(r.key);
    cacheBytes -= r.size;
  }
  for (let i = 0; i < drop.length; i += 500) await chrome.storage.local.remove(drop.slice(i, i + 500));
  for (const k of drop) mem.delete(k.slice(LOCAL_PREFIX.length));
  console.log('[IBT] cache pruned', drop.length, 'entries');
}

function memSet(k: string, v: string) {
  if (mem.size >= MAX_MEM) {
    const first = mem.keys().next().value;
    if (first) mem.delete(first);
  }
  mem.set(k, v);
}

// 64-bit key from two independent 32-bit hashes (djb2 + FNV-1a). Not security,
// just low enough collision odds that a cached paragraph never answers for another.
function hash(s: string): string {
  let a = 5381;
  let b = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = ((a << 5) + a + c) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return a.toString(36) + b.toString(36).padStart(7, '0');
}
