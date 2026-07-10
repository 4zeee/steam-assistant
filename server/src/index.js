import path from "node:path";
import { fileURLToPath } from "node:url";
import { appendFile, mkdir } from "node:fs/promises";
import dotenv from "dotenv";
// Load server/.env regardless of the process working directory.
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env") });
import express from "express";
import cors from "cors";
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
import { getBacklog, setBacklogEntry, STATUSES } from "./backlog.js";
import {
  searchGames,
  buildPriceReport,
  bulkLookupAppids,
  bulkPricesByItadIds,
  itadConfigured,
  ItadError,
} from "./itad.js";

const app = express();
const PORT = process.env.PORT || 3001;

if (!process.env.STEAM_API_KEY) {
  console.warn(
    "STEAM_API_KEY is not set. Copy server/.env.example to server/.env and add your key " +
      "(get one free at https://steamcommunity.com/dev/apikey).",
  );
}

// --- Security hardening ---
app.disable("x-powered-by"); // don't advertise the framework

// Only allow the local dev client (and same-origin) to call the API — not any
// arbitrary website the browser might visit.
const ALLOWED_ORIGINS = [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || ALLOWED_ORIGINS.some((re) => re.test(origin))) return cb(null, true);
      cb(new Error("Origin not allowed"));
    },
  }),
);

app.use(express.json({ limit: "64kb" })); // cap request bodies

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

// Simple in-memory rate limit so the proxied third-party keys can't be abused.
const rateHits = new Map();
app.use("/api", (req, res, next) => {
  const ip = req.ip || "local";
  const now = Date.now();
  let e = rateHits.get(ip);
  if (!e || now > e.resetAt) {
    e = { count: 0, resetAt: now + 60_000 };
    rateHits.set(ip, e);
  }
  if (++e.count > 600) return res.status(429).json({ error: "Too many requests — slow down." });
  next();
});

// Validators for values interpolated into upstream API URLs (avoid injection/SSRF).
const isAppid = (v) => /^\d{1,10}$/.test(String(v));
const isItadId = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(process.env.STEAM_API_KEY) });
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
    const data = await assembleLibrary(req.query.steamid, normalizeCc(req.query.cc), req.query.fresh === "1");
    res.json(data);
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    if (status >= 500) console.error("[/api/library]", err);
    res.status(status).json({ error: err.message || "Unexpected error" });
  }
});

// SSE variant that streams enrichment progress, then the final payload.
app.get("/api/library/stream", async (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders?.();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (!process.env.STEAM_API_KEY) {
    send("fail", { error: "Server is missing STEAM_API_KEY." });
    return res.end();
  }
  try {
    let last = 0;
    const data = await assembleLibrary(
      req.query.steamid,
      normalizeCc(req.query.cc),
      req.query.fresh === "1",
      (done, total) => {
        // Throttle progress events a little.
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
    res.end();
  }
});

// GET /api/wishlist?steamid=&cc= -> wishlist games with names + MSRP (from Steam)
app.get("/api/wishlist", async (req, res) => {
  try {
    const steamid = await resolveSteamId(req.query.steamid);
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
    res.json({ steamid, cc, games });
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    res.status(status).json({ error: err.message || "Unexpected error" });
  }
});

// --- Backlog tracking ---
app.get("/api/backlog", async (req, res) => {
  try {
    const steamid = String(req.query.steamid || "").trim();
    if (!/^\d{17}$/.test(steamid)) {
      return res.status(400).json({ error: "A resolved SteamID64 is required" });
    }
    res.json({ statuses: STATUSES, backlog: await getBacklog(steamid) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/backlog", async (req, res) => {
  try {
    const { steamid, appid, status, hoursToBeat } = req.body || {};
    if (!/^\d{17}$/.test(String(steamid || ""))) {
      return res.status(400).json({ error: "A resolved SteamID64 is required" });
    }
    const patch = {};
    if (status !== undefined) patch.status = status;
    if (hoursToBeat !== undefined) patch.hoursToBeat = hoursToBeat;
    const saved = await setBacklogEntry(String(steamid), String(appid), patch);
    res.json({ ok: true, entry: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Price tracking (IsThereAnyDeal) ---
app.get("/api/price/config", (_req, res) => {
  res.json({ configured: itadConfigured() });
});

app.get("/api/price/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json({ results: [] });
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
    if (req.query.appid && !isAppid(req.query.appid)) return res.status(400).json({ error: "Invalid appid" });
    if (req.query.id && !isItadId(req.query.id)) return res.status(400).json({ error: "Invalid id" });
    const report = await buildPriceReport({
      id: req.query.id,
      appid: req.query.appid,
      title: typeof req.query.title === "string" ? req.query.title.slice(0, 200) : undefined,
      country: normalizeCc(req.query.country).toUpperCase(),
    });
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
    const steamid = await resolveSteamId(req.query.steamid);
    res.json({ achievements: await getRarestAchievements(steamid) });
  } catch (err) {
    const status = err instanceof SteamError ? err.status : 500;
    if (status >= 500) console.error("[/api/rarest]", err);
    res.status(status).json({ error: err.message || "Unexpected error" });
  }
});

// POST /api/feedback — append user feedback to a local log.
const FEEDBACK_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".cache");
app.post("/api/feedback", async (req, res) => {
  try {
    const { message, category, email } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: "Please enter some feedback first." });
    }
    const entry = {
      at: new Date().toISOString(),
      category: String(category || "general").slice(0, 40),
      email: email ? String(email).slice(0, 200) : null,
      message: String(message).slice(0, 5000),
    };
    await mkdir(FEEDBACK_DIR, { recursive: true });
    await appendFile(path.join(FEEDBACK_DIR, "feedback.jsonl"), JSON.stringify(entry) + "\n");
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Bind to loopback only, so the server (and the keys it holds) isn't reachable
// from other devices on the network.
app.listen(PORT, "127.0.0.1", () => {
  console.log(`Steam Assistant API listening on http://localhost:${PORT}`);
});
