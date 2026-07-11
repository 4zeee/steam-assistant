// Per-IP rate limiting, SteamID tracking, concurrent connection caps, and a
// global daily budget. All in-memory — no external store needed.

const RATE_LIMIT = 120;        // requests per minute per IP
const STEAMID_LIMIT = 15;      // unique SteamIDs queried per IP per hour
const CONCURRENT_LIMIT = 7;    // max open SSE connections per IP
const DAILY_BUDGET = 50_000;   // total requests across all IPs per day
const CLEANUP_INTERVAL = 60_000;

// --- LRU-ish counter store with TTL ---

class CounterStore {
  constructor(ttlMs) {
    this.map = new Map();
    this.ttl = ttlMs;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > this.ttl) {
      this.map.delete(key);
      return null;
    }
    return entry;
  }

  inc(key) {
    const now = Date.now();
    const entry = this.map.get(key);
    if (!entry || now - entry.ts > this.ttl) {
      this.map.set(key, { count: 1, ts: now });
      return 1;
    }
    entry.count++;
    return entry.count;
  }

  dec(key) {
    const entry = this.map.get(key);
    if (!entry) return 0;
    entry.count = Math.max(0, entry.count - 1);
    return entry.count;
  }

  cleanup() {
    const now = Date.now();
    for (const [k, v] of this.map) {
      if (now - v.ts > this.ttl) this.map.delete(k);
    }
  }

  get size() { return this.map.size; }
}

// Per-minute request counter (sliding window approximated by per-second buckets)
const requestBuckets = new CounterStore(60_000);

// Per-hour unique SteamID sets (keyed by `${ip}:${hour}`)
const steamIdSets = new Map(); // ip:hour -> Set<steamid>
const steamIdHourTtl = 3_600_000;

// Per-IP concurrent SSE connection count
const concurrent = new CounterStore(300_000); // 5 min TTL as safety net

// Global daily budget
let dailyCount = 0;
let dailyReset = nextMidnightUtc();

function nextMidnightUtc() {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.getTime();
}

// --- Client IP extraction ---
// Works with Fly.io (Fly-Client-IP), Cloudflare (CF-Connecting-IP), or
// X-Forwarded-For as fallback. In dev, falls back to socket address.

export function clientIp(req) {
  return (
    req.headers["fly-client-ip"] ||
    req.headers["cf-connecting-ip"] ||
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.ip ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

// --- Middleware: per-IP rate limiter (120 req/min) ---

export function rateLimiter(req, res, next) {
  const ip = clientIp(req);
  const key = `rl:${ip}`;
  const count = requestBuckets.inc(key);

  const remaining = Math.max(0, RATE_LIMIT - count);
  const resetSeconds = 60;

  res.set("X-RateLimit-Limit", String(RATE_LIMIT));
  res.set("X-RateLimit-Remaining", String(remaining));
  res.set("X-RateLimit-Reset", String(resetSeconds));

  if (count > RATE_LIMIT) {
    return res.status(429).json({ error: "Too many requests — please slow down." });
  }
  next();
}

// --- Middleware: global daily budget ---

export function globalBudget(req, res, next) {
  const now = Date.now();
  if (now >= dailyReset) {
    dailyCount = 0;
    dailyReset = nextMidnightUtc();
  }

  dailyCount++;

  if (dailyCount > DAILY_BUDGET) {
    return res.status(503).json({ error: "Server is at capacity — try again later." });
  }
  next();
}

// --- SteamID tracking (per IP, per hour) ---

export function trackSteamId(ip, steamid) {
  if (!steamid) return true;
  const hour = Math.floor(Date.now() / steamIdHourTtl);
  const setKey = `${ip}:${hour}`;
  let set = steamIdSets.get(setKey);
  if (!set) {
    set = new Set();
    steamIdSets.set(setKey, set);
  }
  set.add(String(steamid));
  return set.size <= STEAMID_LIMIT;
}

export function getSteamIdCount(ip) {
  const hour = Math.floor(Date.now() / steamIdHourTtl);
  const set = steamIdSets.get(`${ip}:${hour}`);
  return set ? set.size : 0;
}

// --- SSE concurrent connection tracking ---

export function trackConnection(ip) {
  const key = `sse:${ip}`;
  const count = concurrent.inc(key);
  return count <= CONCURRENT_LIMIT;
}

export function releaseConnection(ip) {
  concurrent.dec(`sse:${ip}`);
}

// --- Cleanup timer ---
// Prevents unbounded memory growth from stale entries.

setInterval(() => {
  requestBuckets.cleanup();
  concurrent.cleanup();

  // Prune old SteamID sets
  const cutoff = Date.now() - steamIdHourTtl * 2;
  for (const [k, v] of steamIdSets) {
    const hour = Number(k.split(":").pop());
    if (hour * steamIdHourTtl < cutoff) steamIdSets.delete(k);
  }
}, CLEANUP_INTERVAL);

// --- Stats (bounded, for health checks only) ---

export function securityStats() {
  return {
    dailyRequests: dailyCount,
    dailyBudget: DAILY_BUDGET,
    dailyResetsAt: new Date(dailyReset).toISOString(),
    trackedIPs: requestBuckets.size,
    openSSE: concurrent.size,
  };
}
