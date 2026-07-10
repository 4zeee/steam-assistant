// IsThereAnyDeal (ITAD) client — powers price search, current deals across stores,
// all-time lows, and price history. Docs: https://docs.isthereanydeal.com/
import { cacheGet, cacheSet } from "./cache.js";

const ITAD = "https://api.isthereanydeal.com";
const KEY = () => process.env.ITAD_API_KEY;
const REPORT_TTL = 3 * 60 * 60 * 1000; // 3h — prices move slowly
const HISTORY_SINCE = "2008-01-01T00:00:00Z";
const STEAM_SHOP_ID = 61;

export const itadConfigured = () => Boolean(KEY());

class ItadError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function itad(path, { method = "GET", query = {}, body } = {}) {
  if (!KEY()) throw new ItadError("ITAD_API_KEY is not configured on the server", 503);
  const qs = new URLSearchParams({ key: KEY(), ...query });
  const url = `${ITAD}${path}?${qs}`;
  const opts = {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  };
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, opts);
    if (res.status === 429 && attempt < 3) {
      await sleep(1500 * (attempt + 1)); // ride out ITAD's rate limit
      continue;
    }
    if (!res.ok) throw new ItadError(`ITAD request failed (${res.status})`, res.status);
    return res.json();
  }
}

export async function searchGames(title) {
  const data = await itad("/games/search/v1", { query: { title, results: 12 } });
  return (data || []).map((g) => ({
    id: g.id,
    title: g.title,
    type: g.type,
    boxart: g.assets?.boxart || g.assets?.banner300 || null,
  }));
}

const chunk = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

// Map many Steam appids -> ITAD game ids in a few calls. Steam is shop id 61 and
// its game keys are "app/<appid>". Returns Map<string appid, string itadId>.
export async function bulkLookupAppids(appids) {
  const map = new Map();
  for (const group of chunk(appids, 200)) {
    try {
      const res = await itad("/lookup/id/shop/61/v1", {
        method: "POST",
        body: group.map((a) => `app/${a}`),
      });
      // Record every appid from a successful response — null means "not on ITAD".
      // Absent from the map means the lookup failed, so callers can retry.
      for (const a of group) map.set(String(a), res?.[`app/${a}`] || null);
    } catch {
      /* leave this group's appids absent so callers retry instead of caching a miss */
    }
  }
  return map;
}

// Current price per ITAD id (batched). Prefers the Steam listing, else cheapest.
// Returns Map<itadId, { priceCents, regularCents, currency, cut, shop }>.
export async function bulkPricesByItadIds(ids, country = "US") {
  const cc = country.toUpperCase();
  const byId = new Map();
  for (const group of chunk(ids, 100)) {
    try {
      const arr = await itad("/games/prices/v3", {
        method: "POST",
        query: { country: cc },
        body: group,
      });
      for (const entry of arr || []) {
        const deals = entry.deals || [];
        const steam = deals.find((d) => d.shop?.id === STEAM_SHOP_ID);
        const best =
          steam ||
          [...deals].sort((a, b) => (a.price?.amountInt ?? Infinity) - (b.price?.amountInt ?? Infinity))[0];
        byId.set(entry.id, {
          priceCents: best?.price?.amountInt ?? null,
          regularCents: best?.regular?.amountInt ?? null,
          currency: best?.price?.currency ?? best?.regular?.currency ?? entry.historyLow?.all?.currency ?? null,
          cut: best?.cut ?? 0,
          shop: best?.shop?.name ?? null,
          lowCents: entry.historyLow?.all?.amountInt ?? null,
        });
      }
    } catch {
      /* skip this group */
    }
  }
  return byId;
}

async function lookupByAppid(appid) {
  const data = await itad("/games/lookup/v1", { query: { appid: String(appid) } });
  return data?.found ? data.game : null;
}

const priceOf = (p) => (p ? { amount: p.amount, cents: p.amountInt, currency: p.currency } : null);

// Build a full price report for one game (by ITAD id or Steam appid).
export async function buildPriceReport({ id, appid, title, country = "US" }) {
  const cc = country.toUpperCase();

  // Resolve to an ITAD game id.
  let gameId = id || null;
  if (!gameId && appid) gameId = (await lookupByAppid(appid))?.id || null;
  if (!gameId && title) gameId = (await searchGames(title))[0]?.id || null;
  if (!gameId) throw new ItadError("Game not found on IsThereAnyDeal", 404);

  const cacheKey = `${gameId}:${cc}`;
  const cached = await cacheGet("itad", cacheKey, REPORT_TTL);
  if (cached !== undefined) return cached;

  // info/v2 gives authoritative title/appid/box art regardless of how we got here.
  const [info, prices, hist] = await Promise.all([
    itad("/games/info/v2", { query: { id: gameId } }).catch(() => null),
    itad("/games/prices/v3", { method: "POST", query: { country: cc, shops: "" }, body: [gameId] }),
    itad("/games/history/v2", { query: { country: cc, id: gameId, since: HISTORY_SINCE } }),
  ]);
  const game = {
    id: gameId,
    title: info?.title || title || null,
    assets: info?.assets || null,
    appid: info?.appid || appid || null,
  };

  const priceInfo = prices?.[0] || {};
  const deals = (priceInfo.deals || [])
    .map((d) => ({
      shop: d.shop?.name,
      shopId: d.shop?.id,
      price: priceOf(d.price),
      regular: priceOf(d.regular),
      cut: d.cut ?? 0,
      storeLow: priceOf(d.storeLow),
      url: d.url || null,
    }))
    .sort((a, b) => (a.price?.cents ?? Infinity) - (b.price?.cents ?? Infinity));

  // History: prefer the Steam price timeline; fall back to lowest-across-stores.
  const points = (hist || [])
    .map((p) => ({
      t: p.timestamp,
      cents: p.deal?.price?.amountInt ?? null,
      amount: p.deal?.price?.amount ?? null,
      cut: p.deal?.cut ?? 0,
      shopId: p.shop?.id,
    }))
    .filter((p) => p.cents != null)
    .sort((a, b) => new Date(a.t) - new Date(b.t));
  let series = points.filter((p) => p.shopId === STEAM_SHOP_ID);
  let source = "steam";
  if (series.length < 4) {
    source = "lowest";
    // Collapse all-store points to the running lowest price at each timestamp.
    const byTime = new Map();
    for (const p of points) {
      const prev = byTime.get(p.t);
      if (!prev || p.cents < prev.cents) byTime.set(p.t, p);
    }
    series = [...byTime.values()].sort((a, b) => new Date(a.t) - new Date(b.t));
  }
  const history = series.map((p) => ({ t: p.t, amount: p.amount, cut: p.cut }));

  // MSRP = the regular (non-sale) price; prefer the Steam listing. ITAD only sets
  // `regular` when a game is discounted, so at full price fall back to the current price.
  const msrpSource = deals.find((d) => d.shopId === STEAM_SHOP_ID) || deals[0];
  const msrp = msrpSource?.regular || msrpSource?.price || null;

  const report = {
    game: { id: game.id, title: game.title, boxart: game.assets?.boxart || null, appid: game.appid },
    country: cc,
    current: deals[0] || null,
    msrp,
    deals,
    lows: {
      all: priceOf(priceInfo.historyLow?.all),
      y1: priceOf(priceInfo.historyLow?.y1),
      m3: priceOf(priceInfo.historyLow?.m3),
    },
    history,
    historySource: source,
  };

  await cacheSet("itad", cacheKey, report);
  return report;
}

export { ItadError };
