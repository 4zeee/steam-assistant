import path from "node:path";
import { fileURLToPath } from "node:url";
import { appendFile, mkdir, stat, rename } from "node:fs/promises";
import dotenv from "dotenv";
// Load server/.env regardless of the process working directory.
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env") });
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimiter, globalBudget, clientIp, trackSteamId, trackConnection, releaseConnection } from "./security.js";
import {
  resolveSteamId,
  getPlayerSummary,
  getMiniProfile,
  getEquippedProfileBackground,
  getWishlistAppids,
  getStoreItems,
  getRarestAchievements,
  buildLibrary,
  SteamError,
} from "./steam.js";
import {
  searchGames,
  buildPriceReport,
  bulkLookupAppids,
  bulkPricesByItadIds,
  itadConfigured,
  ItadError,
} from "./itad.js";
import { mailConfigured, sendFeedbackEmail } from "./mail.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;
const PROD = process.env.NODE_ENV === "production";

if (!process.env.STEAM_API_KEY) {
  console.warn(
    "STEAM_API_KEY is not set. Copy server/.env.example to server/.env and add your key " +
      "(get one free at https://steamcommunity.com/dev/apikey).",
  );
}

// --- Security hardening ---
app.disable("x-powered-by");

if (PROD) {
  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    if (req.headers["x-forwarded-proto"] === "http" && req.headers.host) {
      // Only allow safe characters in the Host header to prevent CRLF injection.
      const host = req.headers.host;
      if (/^[a-zA-Z0-9._: -]+$/.test(host)) {
        return res.redirect(308, `https://${host}${req.url}`);
      }
    }
    next();
  });
}

// Security headers + a Content-Security-Policy scoped to the CDNs the app uses.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "https://*.steamstatic.com", "https://*.steampowered.com", "https://assets.isthereanydeal.com"],
        mediaSrc: ["'self'", "https://*.steamstatic.com"],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: PROD ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: PROD ? { maxAge: 31536000, includeSubDomains: true } : false,
  }),
);

// CORS only matters for the API, and only when the client is on a DIFFERENT
// origin than the server: in dev (Vite :5173 -> API :3001), or in prod if
// APP_ORIGIN is set. When the client is served same-origin (prod, no APP_ORIGIN),
// CORS isn't needed and isn't applied — so it never touches the static assets.
const corsOrigins = PROD
  ? (process.env.APP_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean)
  : [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
if (corsOrigins.length) {
  app.use(
    "/api",
    cors({
      origin(origin, cb) {
        // Never throw (that surfaces as a 500); disallowed just omits CORS headers.
        if (!origin) return cb(null, true);
        cb(null, corsOrigins.some((o) => (o instanceof RegExp ? o.test(origin) : o === origin)));
      },
    }),
  );
}

// --- SECURITY MIDDLEWARE ---
// Per-IP rate limiting, global daily budget, and request logging.
app.use("/api", rateLimiter);
app.use("/api", globalBudget);

app.use((req, res, next) => {
  const start = Date.now();
  const ip = clientIp(req);
  console.log(`${req.method} ${req.url} [${ip}]`);
  const origEnd = res.end;
  res.end = function (...args) {
    console.log(`  -> ${res.statusCode} (${Date.now() - start}ms)`);
    return origEnd.apply(this, args);
  };
  next();
});

// Request timeout — kill requests that take too long (90s for heavy endpoints).
app.use("/api", (req, res, next) => {
  req.setTimeout(90_000, () => {
    if (!res.headersSent) {
      res.status(408).json({ error: "Request timed out." });
    }
  });
  next();
});
// --- END SECURITY ---

app.use(express.json({ limit: "64kb" }));

// Feedback limiter is separate (write endpoint, tighter cap).
const feedbackLimiter = (() => {
  const hits = new Map();
  const WINDOW = 60 * 60_000;
  const MAX = 10;
  setInterval(() => {
    const cutoff = Date.now() - WINDOW;
    for (const [k, v] of hits) { if (v.oldest < cutoff) hits.delete(k); }
  }, WINDOW);
  return (req, res, next) => {
    const ip = clientIp(req);
    const entry = hits.get(ip);
    const now = Date.now();
    if (!entry || entry.oldest < now - WINDOW) {
      hits.set(ip, { count: 1, oldest: now });
      return next();
    }
    entry.count++;
    if (entry.count > MAX) return res.status(429).json({ error: "Too many requests — please slow down." });
    next();
  };
})();

// Validators for values interpolated into upstream API URLs (avoid injection/SSRF).
const isAppid = (v) => /^\d{1,10}$/.test(String(v));
const isItadId = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v));
// Keep internal error details out of production responses.
const errBody = (err, status) => ({ error: status >= 500 && PROD ? "Something went wrong." : err.message || "Unexpected error" });

// Mark a successful read-only response as edge-cacheable (per full URL). Set only
// on success so a CDN never caches an error/transient failure. `s` = shared-cache
// seconds; browsers get a shorter max-age; stale-while-revalidate smooths spikes.
const setCache = (res, s) =>
  res.set("Cache-Control", `public, max-age=${Math.min(s, 120)}, s-maxage=${s}, stale-while-revalidate=86400`);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

const normalizeCc = (raw) =>
  (String(raw || process.env.STEAM_COUNTRY_CODE || "us").toLowerCase().replace(/[^a-z]/g, "").slice(0, 2)) || "us";

// Assemble the full library payload. onProgress(done,total) is called as games enrich.
async function assembleLibrary(steamidInput, cc, fresh, onProgress) {
  const steamid = await resolveSteamId(steamidInput);
  const [profile, mini, profileBg, games] = await Promise.all([
    getPlayerSummary(steamid).catch(() => null),
    getMiniProfile(steamid).catch(() => null),
    getEquippedProfileBackground(steamid).catch(() => null),
    buildLibrary(steamid, { cc, fresh, onProgress }),
  ]);
  const currency = games.find((g) => g.currency)?.currency || null;
  return {
    steamid,
    cc,
    currency,
    profile: profile
      ? {
          name: profile.personaname,
          avatar: mini?.animatedAvatar || profile.avatarfull,
          staticAvatar: profile.avatarfull,
          profileUrl: profile.profileurl,
          level: mini?.level ?? null,
          backgroundVideo: mini?.backgroundVideo ?? null,
          backgroundImage: mini?.backgroundImage ?? null,
          avatarFrame: mini?.avatarFrame ?? null,
          favoriteBadge: mini?.favoriteBadge ?? null,
          appBackgroundImage: profileBg?.image ?? null,
          appBackgroundVideoWebm: profileBg?.videoWebm ?? null,
          appBackgroundVideoMp4: profileBg?.videoMp4 ?? null,
        }
      : null,
    count: games.length,
    games,
  };
}

// GET /api/library?steamid=<id | vanity | profile url>&cc=&fresh=
app.get("/api/library", async (req, res) => {
  if (!process.env.STEAM_API_KEY) {
    return res.status(500).json({ error: "Server is missing STEAM_API_KEY. See server/.env.example." });
  }
  try {
    const ip = clientIp(req);
    const data = await assembleLibrary(req.query.steamid, normalizeCc(req.query.cc), req.query.fresh === "1");
    if (!trackSteamId(ip, data.steamid)) {
      return res.status(429).json({ error: `Too many different profiles from this IP — limit is 15 per hour.` });
    }
    setCache(res, 600);
    res.json(data);
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    if (status >= 500) console.error("[/api/library]", err);
    res.status(status).json(errBody(err, status));
  }
});

// SSE variant that streams enrichment progress, then the final payload.
app.get("/api/library/stream", async (req, res) => {
  const ip = clientIp(req);
  if (!trackConnection(ip)) {
    return res.status(429).json({ error: "Too many concurrent connections — close some tabs." });
  }
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders?.();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (!process.env.STEAM_API_KEY) {
    send("fail", { error: "Server is missing STEAM_API_KEY." });
    releaseConnection(ip);
    return res.end();
  }
  try {
    let last = 0;
    const data = await assembleLibrary(
      req.query.steamid,
      normalizeCc(req.query.cc),
      req.query.fresh === "1",
      (done, total) => {
        if (done - last >= 5 || done === total) {
          last = done;
          send("progress", { done, total });
        }
      },
    );
    send("done", data);
  } catch (err) {
    send("fail", { error: err.message || "Unexpected error" });
  } finally {
    releaseConnection(ip);
    res.end();
  }
});

// GET /api/wishlist?steamid=&cc= -> wishlist games with names + MSRP (from Steam)
app.get("/api/wishlist", async (req, res) => {
  try {
    const ip = clientIp(req);
    const steamid = await resolveSteamId(req.query.steamid);
    if (!trackSteamId(ip, steamid)) {
      return res.status(429).json({ error: "Too many different profiles from this IP — limit is 15 per hour." });
    }
    const cc = normalizeCc(req.query.cc);
    const appids = await getWishlistAppids(steamid);
    const items = await getStoreItems(appids, cc);
    const games = appids.map((appid) => {
      const it = items.get(appid) || {};
      return {
        appid,
        name: it.name || null,
        priceCents: it.priceCents ?? null,
        msrpCents: it.msrpCents ?? null,
      };
    });
    setCache(res, 600);
    res.json({ steamid, cc, games });
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    res.status(status).json(errBody(err, status));
  }
});

// --- Price tracking (IsThereAnyDeal) ---
app.get("/api/price/config", (_req, res) => {
  setCache(res, 3600);
  res.json({ configured: itadConfigured() });
});

app.get("/api/price/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json({ results: [] });
    setCache(res, 3600);
    res.json({ results: await searchGames(q) });
  } catch (err) {
    const status = err instanceof ItadError ? err.status : 500;
    res.status(status).json({ error: err.message });
  }
});

// POST /api/prices/bulk { items: [{appid, id}] } — light current/low/MSRP for many
// games in a couple of batched ITAD calls (used by the watchlist).
app.post("/api/prices/bulk", async (req, res) => {
  try {
    const cc = normalizeCc(req.query.cc || req.body?.cc).toUpperCase();
    // Keep only well-formed ids/appids before they reach upstream URLs.
    const items = (Array.isArray(req.body?.items) ? req.body.items : [])
      .filter((i) => (i.id && isItadId(i.id)) || isAppid(i.appid))
      .slice(0, 500);
    const appids = items.filter((i) => i.appid && !i.id).map((i) => i.appid);
    const idMap = appids.length ? await bulkLookupAppids(appids) : new Map();
    const idOf = (it) => it.id || idMap.get(String(it.appid)) || null;
    const allIds = [...new Set(items.map(idOf).filter(Boolean))];
    const byItad = allIds.length ? await bulkPricesByItadIds(allIds, cc) : new Map();
    const prices = {};
    for (const it of items) {
      const key = String(it.id || it.appid);
      const p = byItad.get(idOf(it));
      prices[key] = p
        ? {
            currentCents: p.priceCents ?? null,
            lowCents: p.lowCents ?? null,
            msrpCents: p.regularCents ?? p.priceCents ?? null,
            currency: p.currency ?? null,
          }
        : null;
    }
    res.json({ prices });
  } catch (err) {
    const status = err instanceof ItadError ? err.status : 500;
    res.status(status).json({ error: err.message });
  }
});

// GET /api/price?appid=... | id=... | title=... & country=US
app.get("/api/price", async (req, res) => {
  try {
    if (!req.query.appid && !req.query.id && !req.query.title) {
      return res.status(400).json({ error: "Provide appid, id, or title" });
    }
    if (req.query.appid && !isAppid(req.query.appid)) return res.status(400).json({ error: "Invalid appid" });
    if (req.query.id && !isItadId(req.query.id)) return res.status(400).json({ error: "Invalid id" });
    const report = await buildPriceReport({
      id: req.query.id,
      appid: req.query.appid,
      title: typeof req.query.title === "string" ? req.query.title.slice(0, 200) : undefined,
      country: normalizeCc(req.query.country).toUpperCase(),
    });
    setCache(res, 3600);
    res.json(report);
  } catch (err) {
    const status = err instanceof ItadError ? err.status : 500;
    if (status >= 500) console.error("[/api/price]", err);
    res.status(status).json({ error: err.message });
  }
});

// GET /api/rarest?steamid= -> the player's rarest earned achievements
app.get("/api/rarest", async (req, res) => {
  try {
    const ip = clientIp(req);
    const steamid = await resolveSteamId(req.query.steamid);
    if (!trackSteamId(ip, steamid)) {
      return res.status(429).json({ error: "Too many different profiles from this IP — limit is 15 per hour." });
    }
    setCache(res, 3600);
    res.json({ achievements: await getRarestAchievements(steamid) });
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    if (status >= 500) console.error("[/api/rarest]", err);
    res.status(status).json(errBody(err, status));
  }
});

// POST /api/feedback — append user feedback to a local log.
const FEEDBACK_DIR = process.env.CACHE_DIR || path.join(__dirname, "..", ".cache");
const FEEDBACK_MAX_BYTES = 5 * 1024 * 1024; // 5 MB — rotate when exceeded
app.post("/api/feedback", feedbackLimiter, async (req, res) => {
  try {
    const { message, category, email } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: "Please enter some feedback first." });
    }
    // Strip control characters (except \n \r \t) to prevent log injection.
    const clean = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
    const entry = {
      at: new Date().toISOString(),
      category: clean(category || "general").slice(0, 40),
      email: email ? clean(email).slice(0, 200) : null,
      message: clean(message).slice(0, 5000),
    };
    await mkdir(FEEDBACK_DIR, { recursive: true, mode: 0o700 });
    const filePath = path.join(FEEDBACK_DIR, "feedback.jsonl");
    // Rotate if file exceeds size limit.
    try {
      const st = await stat(filePath);
      if (st.size > FEEDBACK_MAX_BYTES) {
        await rename(filePath, filePath + "." + Date.now());
      }
    } catch { /* file may not exist yet */ }
    await appendFile(filePath, JSON.stringify(entry) + "\n", { mode: 0o600 });
    if (mailConfigured()) {
      sendFeedbackEmail(entry).catch((e) => console.error("[feedback email]", e.message));
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json(errBody(err, 500));
  }
});

// In production, serve the built client from the same origin (so there's no
// cross-origin surface) with an SPA fallback. In dev, Vite serves the client.
if (PROD) {
  const dist = path.join(__dirname, "..", "..", "client", "dist");
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
}

// 404 for unknown /api/ routes: return JSON, not Express's default HTML page.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Endpoint not found" });
});

// Catch-all error handler: always return JSON for /api/ routes (never HTML).
app.use("/api", (err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error("[api error]", err);
  if (!res.headersSent) {
    res.status(status).json({ error: status >= 500 && PROD ? "Something went wrong." : err.message || "Unexpected error" });
  }
});

// Dev binds to loopback (keys not reachable off-machine); prod binds to all
// interfaces so the host's proxy can route to the container.
const HOST = PROD ? "0.0.0.0" : "127.0.0.1";
app.listen(PORT, HOST, () => {
  console.log(`Ludus listening on ${HOST}:${PORT}${PROD ? " (production)" : ""}`);
});