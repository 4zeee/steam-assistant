import { useCallback, useEffect, useState } from "react";

const LS = "steamAssistant.watchlist";

// A local price watchlist. Each entry: { key, id, appid, title, boxart, target }
// where `target` is an optional target price (in major units) to flag drops.
export function useWatchlist() {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LS) || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(LS, JSON.stringify(items));
  }, [items]);

  const keyOf = (g) => String(g.id || g.appid);

  const add = useCallback((g) => {
    setItems((prev) => {
      const key = keyOf(g);
      if (prev.some((i) => i.key === key)) return prev;
      return [
        ...prev,
        { key, id: g.id || null, appid: g.appid || null, title: g.title, boxart: g.boxart || null, target: null },
      ];
    });
  }, []);

  const addMany = useCallback((games) => {
    setItems((prev) => {
      const have = new Set(prev.map((i) => i.key));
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
      return [...prev, ...additions];
    });
  }, []);

  // Backfill a title once we've resolved it from a price report.
  const setTitle = useCallback((key, title) => {
    if (!title) return;
    setItems((prev) => prev.map((i) => (i.key === key && !i.title ? { ...i, title } : i)));
  }, []);

  const remove = useCallback((key) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const setTarget = useCallback((key, target) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, target } : i)));
  }, []);

  const has = useCallback((g) => items.some((i) => i.key === keyOf(g)), [items]);

  return { items, add, addMany, setTitle, remove, setTarget, has };
}
