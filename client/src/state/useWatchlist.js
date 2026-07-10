import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchWishlist } from "../api.js";

const LS_STORE = "steamAssistant.watchlists"; // { [steamid]: [items] }
const LS_SEEDED = "steamAssistant.watchlistSeeded"; // [steamid] auto-imported

const load = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
};

// Per-account watchlist. Each account's list is isolated (switching profiles
// shows that profile's list), and a profile's Steam wishlist is auto-imported
// the first time the profile is opened.
export function useWatchlist(steamid, country) {
  const [store, setStore] = useState(() => load(LS_STORE, {}));
  const [seeded, setSeeded] = useState(() => load(LS_SEEDED, []));
  const attempted = useRef(new Set()); // dedupe in-flight seeds this session

  useEffect(() => localStorage.setItem(LS_STORE, JSON.stringify(store)), [store]);
  useEffect(() => localStorage.setItem(LS_SEEDED, JSON.stringify(seeded)), [seeded]);

  const items = useMemo(() => (steamid ? store[steamid] || [] : []), [store, steamid]);
  const keyOf = (g) => String(g.id || g.appid);

  const updateFor = useCallback((sid, updater) => {
    setStore((prev) => ({ ...prev, [sid]: updater(prev[sid] || []) }));
  }, []);

  const mergeGames = (list, games) => {
    const have = new Set(list.map((i) => i.key));
    const additions = games
      .map((g) => ({
        key: String(g.id || g.appid),
        id: g.id || null,
        appid: g.appid || null,
        title: g.title || g.name || null,
        boxart: g.boxart || null,
        msrpCents: g.msrpCents ?? null,
        target: null,
      }))
      .filter((g) => !have.has(g.key));
    return [...list, ...additions];
  };

  const add = useCallback((g) => { if (steamid) updateFor(steamid, (l) => mergeGames(l, [g])); }, [steamid, updateFor]);
  const addMany = useCallback((games) => { if (steamid) updateFor(steamid, (l) => mergeGames(l, games)); }, [steamid, updateFor]);
  const remove = useCallback((key) => { if (steamid) updateFor(steamid, (l) => l.filter((i) => i.key !== key)); }, [steamid, updateFor]);
  const setTarget = useCallback((key, target) => {
    if (steamid) updateFor(steamid, (l) => l.map((i) => (i.key === key ? { ...i, target } : i)));
  }, [steamid, updateFor]);
  const has = useCallback((g) => items.some((i) => i.key === keyOf(g)), [items]);

  // Manual re-sync: re-pull the Steam wishlist for the active account.
  const syncWishlist = useCallback(async () => {
    if (!steamid) return { count: 0 };
    const games = await fetchWishlist(steamid, country);
    updateFor(steamid, (l) => mergeGames(l, games));
    return { count: games.length };
  }, [steamid, country, updateFor]);

  // Auto-import a profile's wishlist the first time it's opened.
  useEffect(() => {
    if (!steamid || seeded.includes(steamid) || attempted.current.has(steamid)) return;
    attempted.current.add(steamid);
    fetchWishlist(steamid, country)
      .then((games) => {
        updateFor(steamid, (l) => mergeGames(l, games));
        setSeeded((s) => (s.includes(steamid) ? s : [...s, steamid]));
      })
      .catch(() => attempted.current.delete(steamid)); // allow retry later on failure
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steamid]);

  return { items, add, addMany, remove, setTarget, has, syncWishlist };
}
