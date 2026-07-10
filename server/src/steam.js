// Steam Web API + storefront helpers with disk caching.
import { cacheGet, cacheSet } from "./cache.js";
import { pLimit, sleep } from "./limit.js";
import { bulkLookupAppids, bulkPricesByItadIds, itadConfigured } from "./itad.js";

const API = "https://api.steampowered.com";
const STORE = "https://store.steampowered.com/api";

// Read lazily: ESM imports are hoisted above dotenv.config(), so capturing these
// at module load would grab undefined. Resolve them at call time instead.
const KEY = () => process.env.STEAM_API_KEY;
const CC = () => process.env.STEAM_COUNTRY_CODE || "us";
const LANG = () => process.env.STEAM_LANGUAGE || "en";

// Region-independent metadata (publisher/Metacritic/genres) changes rarely -> 30d.
// Prices (from ITAD, per region) -> 6h. Achievements (per user) -> 6h.
const META_TTL = 30 * 24 * 60 * 60 * 1000;
const PRICE_TTL = 6 * 60 * 60 * 1000;
const ACH_TTL = 6 * 60 * 60 * 1000;

const fmtMoney = (cents, currency) => {
  if (cents == null) return null;
  if (cents === 0) return "Free";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency || ""}`.trim();
  }
};

// Circuit breaker: when the storefront rate-limits us (HTTP 403/429), pause all
// further store calls for a cooldown window so a big library still loads fast
// instead of retrying hundreds of times. Missing prices fill in on next load.
const STORE_COOLDOWN_MS = 90_000;
let storeCooldownUntil = 0;
const storeInCooldown = () => Date.now() < storeCooldownUntil;
const tripStoreCooldown = () => {
  storeCooldownUntil = Date.now() + STORE_COOLDOWN_MS;
};

class SteamError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

async function getJson(url, { retries = 2, retryStatuses = [429] } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url);
    if (retryStatuses.includes(res.status) && attempt < retries) {
      await sleep(1200 * (attempt + 1) * (attempt + 1)); // back off (quadratic)
      continue;
    }
    if (!res.ok) {
      throw new SteamError(`Steam request failed (${res.status})`, res.status);
    }
    return res.json();
  }
}

// Accept a 64-bit SteamID, a full profile URL, or a vanity name.
export async function resolveSteamId(input) {
  const raw = String(input || "").trim();
  if (!raw) throw new SteamError("Steam ID or profile URL is required", 400);

  // Full profile URL forms
  const idUrl = raw.match(/steamcommunity\.com\/profiles\/(\d{17})/);
  if (idUrl) return idUrl[1];
  const vanityUrl = raw.match(/steamcommunity\.com\/id\/([^/]+)/);
  const vanity = vanityUrl ? vanityUrl[1] : raw;

  if (/^\d{17}$/.test(vanity)) return vanity; // already a SteamID64

  const data = await getJson(
    `${API}/ISteamUser/ResolveVanityURL/v1/?key=${KEY()}&vanityurl=${encodeURIComponent(vanity)}`,
  );
  if (data?.response?.success === 1) return data.response.steamid;
  throw new SteamError(`Could not resolve "${raw}" to a Steam account`, 404);
}

export async function getPlayerSummary(steamid) {
  const data = await getJson(
    `${API}/ISteamUser/GetPlayerSummaries/v2/?key=${KEY()}&steamids=${steamid}`,
  );
  return data?.response?.players?.[0] || null;
}

// Community "miniprofile" JSON: Steam level, favorite badge, avatar frame,
// animated avatar, and the (often animated) profile background. Best-effort.
const STEAMID64_BASE = 76561197960265728n;
export async function getMiniProfile(steamid) {
  try {
    const accountId = (BigInt(steamid) - STEAMID64_BASE).toString();
    const data = await getJson(
      `https://steamcommunity.com/miniprofile/${accountId}/json`,
    );
    if (!data || (!data.persona_name && !data.level)) return null;
    const bg = data.profile_background || {};
    return {
      level: data.level ?? null,
      backgroundVideo: bg["video/webm"] || bg["video/mp4"] || null,
      backgroundImage: bg["image/jpeg"] || bg["image/png"] || null,
      avatarFrame: data.avatar_frame || null,
      animatedAvatar: data.animated_avatar || null,
      favoriteBadge: data.favorite_badge
        ? {
            name: data.favorite_badge.name,
            level: data.favorite_badge.level,
            icon: data.favorite_badge.icon,
          }
        : null,
    };
  } catch {
    return null; // background/level are decorative — never fail the request
  }
}

const chunkArr = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

// The user's Steam wishlist (appids, ordered by priority).
export async function getWishlistAppids(steamid) {
  const data = await getJson(
    `${API}/IWishlistService/GetWishlist/v1/?key=${KEY()}&steamid=${steamid}`,
  );
  const items = data?.response?.items;
  if (!Array.isArray(items)) {
    throw new SteamError("No wishlist returned — it may be private.", 403);
  }
  return items.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)).map((i) => i.appid);
}

// Batch name + current price + MSRP straight from Steam's store (no key, lenient
// rate limit). Returns Map<appid, { name, priceCents, msrpCents }>.
export async function getStoreItems(appids, cc) {
  const country = (cc || CC()).toUpperCase();
  const out = new Map();
  for (const group of chunkArr(appids, 100)) {
    try {
      const input = {
        ids: group.map((a) => ({ appid: a })),
        context: { language: "english", country_code: country, steam_realm: 1 },
        data_request: { include_basic_info: true },
      };
      const data = await getJson(
        `${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      );
      for (const it of data?.response?.store_items || []) {
        const appid = it.id ?? it.appid;
        const opt = it.best_purchase_option;
        const final = opt?.final_price_in_cents != null ? Number(opt.final_price_in_cents) : it.is_free ? 0 : null;
        const orig = opt?.original_price_in_cents != null ? Number(opt.original_price_in_cents) : final;
        out.set(appid, { name: it.name || null, priceCents: final, msrpCents: orig });
      }
    } catch {
      /* skip this group */
    }
  }
  return out;
}

export async function getOwnedGames(steamid) {
  const data = await getJson(
    `${API}/IPlayerService/GetOwnedGames/v1/?key=${KEY()}&steamid=${steamid}` +
      `&include_appinfo=true&include_played_free_games=true&format=json`,
  );
  const games = data?.response?.games;
  if (!games) {
    throw new SteamError(
      "No games returned. The profile may be private, or the game details are hidden.",
      403,
    );
  }
  return games;
}

// Region-INDEPENDENT metadata: publisher, developer, Metacritic, genres, release.
// No price here (that now comes from ITAD), so this is cached once per appid and
// never refetched on a region switch.
async function getGameMeta(appid) {
  const cached = await cacheGet("meta", appid, META_TTL);
  if (cached !== undefined) return cached;

  // Skip the network entirely while rate-limited; this game fills in next load.
  if (storeInCooldown()) return null;

  try {
    // The storefront uses HTTP 403 (not 429) when rate-limiting, so retry once on both.
    const data = await getJson(
      `${STORE}/appdetails?appids=${appid}&l=${LANG()}&filters=basic,developers,publishers,genres,release_date`,
      { retries: 1, retryStatuses: [429, 403] },
    );
    const entry = data?.[appid];
    let meta = null;
    if (entry?.success && entry.data) {
      const d = entry.data;
      meta = {
        publishers: d.publishers || [],
        developers: d.developers || [],
        genres: (d.genres || []).map((g) => g.description),
        releaseDate: d.release_date?.date ?? null,
        type: d.type ?? null,
      };
    }
    // Cache only a genuine response — never a rate-limit/network failure.
    await cacheSet("meta", appid, meta);
    return meta;
  } catch (err) {
    if (err?.status === 403 || err?.status === 429) tripStoreCooldown();
    return null;
  }
}

// Steam review scores (% positive + label + count) for many games, batched via
// the store API. Region-independent, cached per appid. Used as the rating
// fallback when a game has no Metacritic score.
async function getReviewScores(appids) {
  const result = new Map();
  const missing = [];
  for (const a of appids) {
    const cached = await cacheGet("reviews", a, META_TTL);
    if (cached !== undefined) result.set(a, cached);
    else missing.push(a);
  }
  if (!missing.length) return result;

  for (const group of chunkArr(missing, 100)) {
    try {
      const input = {
        ids: group.map((a) => ({ appid: a })),
        context: { language: "english", country_code: "US", steam_realm: 1 },
        data_request: { include_reviews: true },
      };
      const data = await getJson(
        `${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      );
      for (const it of data?.response?.store_items || []) {
        const appid = it.id ?? it.appid;
        const s = it.reviews?.summary_filtered;
        const entry =
          s && s.review_count > 0
            ? { percent: s.percent_positive, label: s.review_score_label, count: s.review_count }
            : null;
        result.set(appid, entry);
        await cacheSet("reviews", appid, entry); // definitive answer for this appid
      }
      // appids absent from the response stay uncached and retry next load.
    } catch {
      /* skip this group */
    }
  }
  return result;
}

// Prices for the whole library, sourced from ITAD in a few batched calls
// (bulk appid->id lookup, then batched price fetch). Cached per region+appid.
// Returns Map<appid, { priceCents, priceFormatted, currency }>.
async function getLibraryPrices(appids, cc, fresh = false) {
  const region = (cc || CC()).toLowerCase();
  const result = new Map();
  const missing = [];

  for (const a of appids) {
    const cached = fresh ? undefined : await cacheGet("price", `${region}:${a}`, PRICE_TTL);
    if (cached !== undefined) result.set(a, cached);
    else missing.push(a);
  }
  if (!missing.length || !itadConfigured()) return result;

  try {
    const idMap = await bulkLookupAppids(missing); // appid -> itadId | null (absent = lookup failed)
    const ids = [...new Set([...idMap.values()].filter(Boolean))];
    const byItad = await bulkPricesByItadIds(ids, region.toUpperCase());

    const build = (p) => {
      const cents = p ? p.regularCents ?? p.priceCents ?? null : null; // regular = the game's "worth"
      const lowCents = p?.lowCents ?? null;
      return {
        priceCents: cents,
        priceFormatted: fmtMoney(cents, p?.currency),
        currency: p?.currency ?? null,
        lowestPriceCents: lowCents,
        lowestPriceFormatted: fmtMoney(lowCents, p?.currency),
      };
    };

    for (const a of missing) {
      if (!idMap.has(String(a))) continue; // lookup failed for this one — don't cache, retry next load
      const itadId = idMap.get(String(a));
      if (itadId === null) {
        // Genuinely not on ITAD — a stable answer, safe to cache.
        const entry = build(null);
        result.set(a, entry);
        await cacheSet("price", `${region}:${a}`, entry);
        continue;
      }
      const p = byItad.get(itadId);
      if (p === undefined) continue; // price fetch didn't cover this id (rate-limited chunk) — retry
      const entry = build(p);
      result.set(a, entry);
      await cacheSet("price", `${region}:${a}`, entry);
    }
  } catch {
    // ITAD hiccup: leave the missing ones absent; they retry next load.
  }
  return result;
}

// Completion %: achievements achieved / total. null when a game has no achievements.
async function getCompletion(steamid, appid, hasStats, fresh = false) {
  if (!hasStats) return { completion: null, achieved: 0, total: 0 };
  const cacheKey = `${steamid}:${appid}`;
  const cached = fresh ? undefined : await cacheGet("achievements", cacheKey, ACH_TTL);
  if (cached !== undefined) return cached;

  let result = { completion: null, achieved: 0, total: 0 };
  try {
    const data = await getJson(
      `${API}/ISteamUserStats/GetPlayerAchievements/v1/?appid=${appid}&key=${KEY()}&steamid=${steamid}`,
    );
    const list = data?.playerstats?.achievements;
    if (Array.isArray(list) && list.length > 0) {
      const achieved = list.filter((a) => a.achieved === 1).length;
      result = {
        completion: Math.round((achieved / list.length) * 1000) / 10,
        achieved,
        total: list.length,
      };
    }
  } catch {
    result = { completion: null, achieved: 0, total: 0 };
  }

  await cacheSet("achievements", cacheKey, result);
  return result;
}

// Orchestrate: owned games -> enrich with region-independent meta (Steam store),
// ITAD-sourced prices (batched), and per-user achievement completion.
export async function buildLibrary(steamid, { onProgress, cc, fresh = false } = {}) {
  const games = await getOwnedGames(steamid);

  // Prices (ITAD) and Steam review scores (store API), both batched.
  const appids = games.map((g) => g.appid);
  const [prices, reviews] = await Promise.all([
    getLibraryPrices(appids, cc, fresh),
    getReviewScores(appids),
  ]);

  const metaLimit = pLimit(3); // Steam store is 403-rate-limited; keep it gentle
  const achLimit = pLimit(6); // Steam Web API is far more lenient
  let done = 0;

  const enriched = await Promise.all(
    games.map((g) =>
      (async () => {
        const [meta, comp] = await Promise.all([
          metaLimit(() => getGameMeta(g.appid)),
          achLimit(() => getCompletion(steamid, g.appid, g.has_community_visible_stats, fresh)),
        ]);
        const price = prices.get(g.appid) || null;
        done++;
        onProgress?.(done, games.length);
        return {
          appid: g.appid,
          name: g.name,
          playtimeForever: g.playtime_forever || 0, // minutes
          playtimeHours: Math.round((g.playtime_forever || 0) / 6) / 10,
          playtime2weeks: g.playtime_2weeks || 0,
          lastPlayed: g.rtime_last_played || 0, // unix seconds; 0 = never
          iconUrl: g.img_icon_url
            ? `https://media.steampowered.com/steamcommunity/public/images/apps/${g.appid}/${g.img_icon_url}.jpg`
            : null,
          headerUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/header.jpg`,
          storeUrl: `https://store.steampowered.com/app/${g.appid}`,
          publisher: meta?.publishers?.[0] || null,
          publishers: meta?.publishers || [],
          developer: meta?.developers?.[0] || null,
          priceCents: price?.priceCents ?? null,
          priceFormatted: price?.priceFormatted ?? null,
          lowestPriceCents: price?.lowestPriceCents ?? null,
          lowestPriceFormatted: price?.lowestPriceFormatted ?? null,
          currency: price?.currency ?? null,
          reviewPercent: reviews.get(g.appid)?.percent ?? null,
          reviewLabel: reviews.get(g.appid)?.label ?? null,
          reviewCount: reviews.get(g.appid)?.count ?? null,
          genres: meta?.genres || [],
          releaseDate: meta?.releaseDate || null,
          completion: comp.completion,
          achievementsAchieved: comp.achieved,
          achievementsTotal: comp.total,
        };
      })(),
    ),
  );

  return enriched;
}

export { SteamError };
