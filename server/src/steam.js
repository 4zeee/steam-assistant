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
// Prices (Steam store, ITAD fallback, per region) -> 6h. Achievements (per user) -> 6h.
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

// Steam's "best purchase option" is often a discounted bundle containing the game
// (e.g. House Flipper + a DLC), not the game itself. Prefer the game's own package:
// one named like the game, else best_purchase_option if it's a single-game package.
// Packages that grant no games (currency packs) are skipped. A game only sold inside
// another product (RE Resistance comes with RE3) gets no Steam price, so it can't
// double-count; ITAD or "unpriced" handles it.
const normName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
function gamePurchaseOption(it) {
  const pkgs = (it.purchase_options || []).filter(
    (o) => o.packageid && (o.included_game_count ?? 1) > 0 && Number(o.final_price_in_cents) > 0,
  );
  const best = it.best_purchase_option;
  return (
    pkgs.find((o) => normName(o.purchase_option_name) === normName(it.name)) ||
    (best?.packageid && (best.included_game_count ?? 1) <= 1 && Number(best.final_price_in_cents) > 0 ? best : null) ||
    null
  );
}

// { regularCents, currentCents } for a store item; 0/0 when free; null when
// Steam doesn't sell it (delisted, or only purchasable inside a bundle/sub).
function steamItemPrice(it) {
  if (it.is_free) return { regularCents: 0, currentCents: 0 };
  const opt = gamePurchaseOption(it);
  if (!opt) return null;
  const current = Number(opt.final_price_in_cents);
  const regular = opt.original_price_in_cents != null ? Number(opt.original_price_in_cents) : current;
  return { regularCents: regular, currentCents: current };
}

async function getStoreItemsRaw(appids, cc, onGroup) {
  const country = (cc || CC()).toUpperCase();
  for (const group of chunkArr(appids, 100)) {
    try {
      const input = {
        ids: group.map((a) => ({ appid: a })),
        context: { language: "english", country_code: country, steam_realm: 1 },
        data_request: { include_basic_info: true, include_all_purchase_options: true },
      };
      const data = await getJson(
        `${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      );
      onGroup(group, data?.response?.store_items || []);
    } catch {
      /* skip this group */
    }
  }
}

// Batch name + current price + MSRP straight from Steam's store (no key, lenient
// rate limit). Returns Map<appid, { name, priceCents, msrpCents }>.
export async function getStoreItems(appids, cc) {
  const out = new Map();
  await getStoreItemsRaw(appids, cc, (_group, items) => {
    for (const it of items) {
      const p = steamItemPrice(it);
      out.set(it.id ?? it.appid, {
        name: it.name || null,
        priceCents: p?.currentCents ?? null,
        msrpCents: p?.regularCents ?? null,
      });
    }
  });
  return out;
}

// Steam prices for many appids. Returns Map<appid, { regularCents, currentCents } | null>;
// null = Steam answered but doesn't sell it. Absent = that request failed (retry later).
async function getSteamPrices(appids, cc) {
  const out = new Map();
  await getStoreItemsRaw(appids, cc, (group, items) => {
    for (const a of group) out.set(a, null);
    for (const it of items) out.set(it.id ?? it.appid, steamItemPrice(it));
  });
  return out;
}

// The batch store API gives prices without a currency code, so ask appdetails
// once per region (using any appid Steam sells there). Cached; null if unknown.
async function getRegionCurrency(cc, sampleAppid) {
  const region = (cc || CC()).toLowerCase();
  const cached = await cacheGet("currency", region, META_TTL);
  if (cached !== undefined) return cached;
  if (sampleAppid == null || storeInCooldown()) return null;
  try {
    const data = await getJson(
      `${STORE}/appdetails?appids=${sampleAppid}&cc=${region}&filters=price_overview`,
      { retries: 1, retryStatuses: [429, 403] },
    );
    const currency = data?.[sampleAppid]?.data?.price_overview?.currency || null;
    if (currency) await cacheSet("currency", region, currency);
    return currency;
  } catch (err) {
    if (err?.status === 403 || err?.status === 429) tripStoreCooldown();
    return null;
  }
}

// The large background equipped on the full Steam profile page (distinct from
// the mini-profile background). Best-effort; returns null if none/unavailable.
const COMMUNITY_ASSETS = "https://shared.fastly.steamstatic.com/community_assets/images/";
export async function getEquippedProfileBackground(steamid) {
  try {
    const data = await getJson(
      `${API}/IPlayerService/GetProfileItemsEquipped/v1/?key=${KEY()}&steamid=${steamid}`,
    );
    const bg = data?.response?.profile_background;
    if (!bg || (!bg.image_large && !bg.movie_webm && !bg.movie_mp4)) return null;
    return {
      image: bg.image_large ? COMMUNITY_ASSETS + bg.image_large : null,
      videoWebm: bg.movie_webm ? COMMUNITY_ASSETS + bg.movie_webm : null,
      videoMp4: bg.movie_mp4 ? COMMUNITY_ASSETS + bg.movie_mp4 : null,
    };
  } catch {
    return null;
  }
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
const COOP_CATS = new Set([9, 38, 39, 44, 24]);
const MULTI_CATS = new Set([1, 9, 20, 27, 36, 37, 38, 39, 44, 49]);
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
        data_request: { include_reviews: true, include_category_info: true },
      };
      const data = await getJson(
        `${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      );
      for (const it of data?.response?.store_items || []) {
        const appid = it.id ?? it.appid;
        const s = it.reviews?.summary_filtered;
        const cats = it.categories?.supported_player_categoryids || [];
        const entry = {
          percent: s?.review_count > 0 ? s.percent_positive : null,
          label: s?.review_count > 0 ? s.review_score_label : null,
          count: s?.review_count > 0 ? s.review_count : null,
          coop: cats.some((c) => COOP_CATS.has(c)),
          multiplayer: cats.some((c) => MULTI_CATS.has(c)),
        };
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

// Prices for the whole library. The game's worth is its regular (non-sale) price
// on Steam's own store, matching what Steam/SteamDB show. Games Steam doesn't sell
// (delisted, betas, add-ons bundled with another game) stay unpriced and are flagged
// notOnSteam. ITAD supplies all-time lows. Cached per region+appid.
// Returns Map<appid, { priceCents, priceFormatted, currency, notOnSteam, ... }>.
async function getLibraryPrices(appids, cc, fresh = false) {
  const region = (cc || CC()).toLowerCase();
  const result = new Map();
  const missing = [];

  for (const a of appids) {
    const cached = fresh ? undefined : await cacheGet("price2", `${region}:${a}`, PRICE_TTL);
    if (cached !== undefined) result.set(a, cached);
    else missing.push(a);
  }
  if (!missing.length) return result;

  const steam = await getSteamPrices(missing, region); // appid -> price | null (absent = request failed)

  // ITAD (all-time lows): appid -> itadId | null (absent = lookup failed), then itadId -> price info.
  let idMap = new Map();
  let byItad = new Map();
  if (itadConfigured()) {
    try {
      idMap = await bulkLookupAppids(missing);
      const ids = [...new Set([...idMap.values()].filter(Boolean))];
      byItad = await bulkPricesByItadIds(ids, region.toUpperCase());
    } catch {
      // ITAD hiccup: Steam prices still apply; lows retry next load.
    }
  }

  const sample = missing.find((a) => steam.get(a)?.currentCents > 0);
  const currency =
    (await getRegionCurrency(region, sample)) || [...byItad.values()].find((p) => p.currency)?.currency || null;

  for (const a of missing) {
    const s = steam.get(a);
    const itadId = idMap.get(String(a));
    const p = itadId ? byItad.get(itadId) : undefined;

    const cents = s?.regularCents ?? null;
    const cur = currency || p?.currency || null;
    const lowCents = p?.lowCents ?? null;
    const entry = {
      priceCents: cents,
      priceFormatted: fmtMoney(cents, cur),
      currency: cur,
      notOnSteam: s === null,
      lowestPriceCents: lowCents,
      lowestPriceFormatted: fmtMoney(lowCents, cur),
    };
    result.set(a, entry);

    // Cache only definitive answers: Steam responded, ITAD either isn't configured,
    // says "not listed", or returned this game's lows, and the currency is known.
    const steamDone = steam.has(a);
    const itadDone = !itadConfigured() || itadId === null || (itadId && p !== undefined);
    const curKnown = cur != null || (cents == null && lowCents == null);
    if (steamDone && itadDone && curKnown) await cacheSet("price2", `${region}:${a}`, entry);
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

// ---- Rarest achievements ----
async function getPlayerUnlocks(steamid, appid) {
  const key = `${steamid}:${appid}`;
  const cached = await cacheGet("playerach", key, ACH_TTL);
  if (cached !== undefined) return cached;
  try {
    const data = await getJson(
      `${API}/ISteamUserStats/GetPlayerAchievements/v1/?appid=${appid}&key=${KEY()}&steamid=${steamid}`,
    );
    const list = data?.playerstats?.achievements;
    const unlocked = Array.isArray(list)
      ? list.filter((a) => a.achieved === 1).map((a) => ({ apiname: a.apiname, t: a.unlocktime || 0 }))
      : [];
    await cacheSet("playerach", key, unlocked);
    return unlocked;
  } catch {
    return [];
  }
}

async function getGlobalPct(appid) {
  const cached = await cacheGet("globalach", appid, META_TTL);
  if (cached !== undefined) return cached;
  try {
    const data = await getJson(
      `${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}`,
    );
    const map = {};
    for (const a of data?.achievementpercentages?.achievements || []) map[a.name] = Number(a.percent);
    await cacheSet("globalach", appid, map);
    return map;
  } catch {
    return null;
  }
}

async function getAchSchema(appid) {
  const cached = await cacheGet("achschema", appid, META_TTL);
  if (cached !== undefined) return cached;
  try {
    const data = await getJson(`${API}/ISteamUserStats/GetSchemaForGame/v2/?key=${KEY()}&appid=${appid}`);
    const map = {};
    for (const a of data?.game?.availableGameStats?.achievements || []) {
      map[a.name] = { name: a.displayName || a.name, icon: a.icon || null };
    }
    await cacheSet("achschema", appid, map);
    return map;
  } catch {
    return null;
  }
}

// The player's rarest earned achievements, by global unlock %. Heavy first run
// (per-played-game calls), but everything is cached so reloads are fast.
export async function getRarestAchievements(steamid, limit = 24) {
  const games = (await getOwnedGames(steamid))
    .filter((g) => g.has_community_visible_stats && (g.playtime_forever || 0) > 0)
    .sort((a, b) => (b.playtime_forever || 0) - (a.playtime_forever || 0))
    .slice(0, 50);
  const limitC = pLimit(8);
  const collected = [];
  await Promise.all(
    games.map((g) =>
      limitC(async () => {
        const unlocked = await getPlayerUnlocks(steamid, g.appid);
        if (!unlocked.length) return;
        const [pct, schema] = await Promise.all([getGlobalPct(g.appid), getAchSchema(g.appid)]);
        if (!pct) return;
        for (const u of unlocked) {
          const p = pct[u.apiname];
          if (p == null) continue;
          collected.push({
            appid: g.appid,
            game: g.name,
            name: schema?.[u.apiname]?.name || u.apiname,
            icon: schema?.[u.apiname]?.icon || null,
            percent: p,
            unlockedAt: u.t || null,
          });
        }
      }),
    ),
  );
  collected.sort((a, b) => a.percent - b.percent);
  return collected.slice(0, limit);
}

// Orchestrate: owned games -> enrich with region-independent meta (Steam store),
// prices (Steam store, ITAD fallback; batched), and per-user achievement completion.
export async function buildLibrary(steamid, { onProgress, cc, fresh = false } = {}) {
  const games = await getOwnedGames(steamid);

  // Prices (Steam store + ITAD) and Steam review scores (store API), both batched.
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
          notOnSteam: price?.notOnSteam ?? false,
          reviewPercent: reviews.get(g.appid)?.percent ?? null,
          reviewLabel: reviews.get(g.appid)?.label ?? null,
          reviewCount: reviews.get(g.appid)?.count ?? null,
          coop: reviews.get(g.appid)?.coop ?? false,
          multiplayer: reviews.get(g.appid)?.multiplayer ?? false,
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
