// Simple disk-backed JSON cache. Each "namespace" is one JSON file on disk,
// kept in memory after first load and flushed on write (debounced).
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Override with CACHE_DIR (e.g. a mounted persistent volume) so the cache
// survives restarts/redeploys in production.
export const CACHE_DIR = process.env.CACHE_DIR || path.join(__dirname, "..", ".cache");

const stores = new Map(); // namespace -> { data, loaded, flushTimer }

async function ensureDir() {
  await mkdir(CACHE_DIR, { recursive: true, mode: 0o700 });
}

async function load(namespace) {
  let store = stores.get(namespace);
  if (store?.loaded) return store;
  store = store || { data: {}, loaded: false, flushTimer: null };
  stores.set(namespace, store);
  try {
    const raw = await readFile(path.join(CACHE_DIR, `${namespace}.json`), "utf8");
    store.data = JSON.parse(raw);
  } catch {
    store.data = {}; // missing or corrupt -> start fresh
  }
  store.loaded = true;
  return store;
}

function scheduleFlush(namespace) {
  const store = stores.get(namespace);
  if (!store || store.flushTimer) return;
  store.flushTimer = setTimeout(async () => {
    store.flushTimer = null;
    try {
      await ensureDir();
      await writeFile(
        path.join(CACHE_DIR, `${namespace}.json`),
        JSON.stringify(store.data),
        { mode: 0o600 },
      );
    } catch (err) {
      console.error(`[cache] failed to flush ${namespace}:`, err.message);
    }
  }, 500);
}

// Get a cached entry if present and not older than maxAgeMs (Infinity = never expires).
export async function cacheGet(namespace, key, maxAgeMs = Infinity) {
  const store = await load(namespace);
  const entry = store.data[key];
  if (!entry) return undefined;
  if (maxAgeMs !== Infinity && Date.now() - entry.t > maxAgeMs) return undefined;
  return entry.v;
}

export async function cacheSet(namespace, key, value) {
  const store = await load(namespace);
  store.data[key] = { t: Date.now(), v: value };
  scheduleFlush(namespace);
}
