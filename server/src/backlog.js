// Persistent backlog-status store. One JSON file, keyed by "steamid:appid".
// Statuses are user-set overrides; auto-detection from achievement % happens
// on the client. No TTL — these are the user's own tracking data.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, "..", ".cache");
const FILE = path.join(CACHE_DIR, "backlog.json");

export const STATUSES = [
  "unplayed",
  "backlog",
  "in_progress",
  "beaten",
  "completed",
  "abandoned",
];

let data = null;
let flushTimer = null;

async function load() {
  if (data) return data;
  try {
    data = JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    data = {};
  }
  return data;
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    try {
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(FILE, JSON.stringify(data));
    } catch (err) {
      console.error("[backlog] flush failed:", err.message);
    }
  }, 300);
}

// Return { "<appid>": { status, updatedAt } } for one account.
export async function getBacklog(steamid) {
  const all = await load();
  const prefix = `${steamid}:`;
  const out = {};
  for (const [key, val] of Object.entries(all)) {
    if (key.startsWith(prefix)) out[key.slice(prefix.length)] = val;
  }
  return out;
}

// Merge a patch ({ status?, hoursToBeat? }) into one game's entry. Passing a
// field as null clears just that field; when nothing meaningful is left, the
// whole entry is removed.
export async function setBacklogEntry(steamid, appid, patch) {
  const all = await load();
  const key = `${steamid}:${appid}`;
  const next = { ...(all[key] || {}) };
  delete next.updatedAt;

  if (patch.status !== undefined) {
    if (patch.status === null || patch.status === "") delete next.status;
    else if (!STATUSES.includes(patch.status)) throw new Error(`Invalid status "${patch.status}"`);
    else next.status = patch.status;
  }
  if (patch.hoursToBeat !== undefined) {
    const h = patch.hoursToBeat;
    if (h === null || h === "" || Number.isNaN(Number(h)) || Number(h) <= 0) delete next.hoursToBeat;
    else next.hoursToBeat = Number(h);
  }

  if (next.status === undefined && next.hoursToBeat === undefined) {
    delete all[key];
    scheduleFlush();
    return null;
  }
  next.updatedAt = new Date().toISOString();
  all[key] = next;
  scheduleFlush();
  return next;
}
