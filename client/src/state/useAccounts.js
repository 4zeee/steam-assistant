import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_REGION, regionByCc } from "../lib/regions.js";

const LS_IDS = "steamAssistant.accountInputs";
const LS_ACTIVE = "steamAssistant.activeId";
const LS_REGION = "steamAssistant.regionCc";

// Load a library over SSE so we can surface enrichment progress. Resolves with
// the final payload; rejects with an Error on failure.
function streamLibrary(input, cc, fresh, onProgress) {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({ steamid: input });
    if (cc) qs.set("cc", cc);
    if (fresh) qs.set("fresh", "1");
    const es = new EventSource(`/api/library/stream?${qs.toString()}`);
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      es.close();
      fn(arg);
    };
    es.addEventListener("progress", (e) => {
      try { onProgress?.(JSON.parse(e.data)); } catch { /* ignore */ }
    });
    es.addEventListener("done", (e) => {
      try { finish(resolve, JSON.parse(e.data)); } catch (err) { finish(reject, err); }
    });
    es.addEventListener("fail", (e) => {
      let msg = "Request failed";
      try { msg = JSON.parse(e.data).error; } catch { /* ignore */ }
      finish(reject, new Error(msg));
    });
    es.onerror = () => finish(reject, new Error("Lost connection to the server"));
  });
}

export function useAccounts() {
  const [accounts, setAccounts] = useState({});
  const [loading, setLoading] = useState({}); // key -> true
  const [progress, setProgress] = useState({}); // key -> { done, total }
  const [errors, setErrors] = useState({});
  const [activeId, setActiveId] = useState(() => localStorage.getItem(LS_ACTIVE) || null);
  const [region, setRegionState] = useState(() =>
    regionByCc(localStorage.getItem(LS_REGION) || DEFAULT_REGION.cc),
  );
  const bootstrapped = useRef(false);

  const load = useCallback(async (input, cc, fresh = false) => {
    const key = String(input || "").trim();
    if (!key) return;
    setLoading((l) => ({ ...l, [key]: true }));
    setErrors((e) => {
      const { [key]: _, ...rest } = e;
      return rest;
    });
    try {
      const data = await streamLibrary(key, cc, fresh, (p) =>
        setProgress((pr) => ({ ...pr, [key]: p })),
      );
      setAccounts((prev) => ({
        ...prev,
        [data.steamid]: {
          steamid: data.steamid,
          profile: data.profile,
          games: data.games,
          count: data.count,
          currency: data.currency,
          cc: data.cc,
          loadedAt: prev[data.steamid]?.loadedAt || Date.now(),
          refreshedAt: Date.now(),
        },
      }));
      setActiveId((cur) => cur || data.steamid);
      const stored = JSON.parse(localStorage.getItem(LS_IDS) || "[]");
      localStorage.setItem(LS_IDS, JSON.stringify([...new Set([...stored, data.steamid])]));
      return data.steamid;
    } catch (err) {
      setErrors((e) => ({ ...e, [key]: err.message }));
      throw err;
    } finally {
      setLoading((l) => {
        const { [key]: _, ...rest } = l;
        return rest;
      });
      setProgress((pr) => {
        const { [key]: _, ...rest } = pr;
        return rest;
      });
    }
  }, []);

  const addAccount = useCallback((input) => load(input, region.cc), [load, region.cc]);

  // Re-pull the active account with fresh prices/achievements (bypasses cache).
  const refreshActive = useCallback(() => {
    if (activeId) return load(activeId, region.cc, true);
  }, [activeId, region.cc, load]);

  const removeAccount = useCallback((steamid) => {
    setAccounts((prev) => {
      const { [steamid]: _, ...rest } = prev;
      return rest;
    });
    const stored = JSON.parse(localStorage.getItem(LS_IDS) || "[]").filter((id) => id !== steamid);
    localStorage.setItem(LS_IDS, JSON.stringify(stored));
    setActiveId((cur) => (cur === steamid ? stored[0] || null : cur));
  }, []);

  const changeRegion = useCallback(
    (cc) => {
      const next = regionByCc(cc);
      setRegionState(next);
      localStorage.setItem(LS_REGION, next.cc);
      // Stagger reloads to avoid overwhelming the server with parallel requests.
      Object.keys(accounts).forEach((id, i) => {
        setTimeout(() => load(id, next.cc).catch(() => {}), i * 200);
      });
    },
    [accounts, load],
  );

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    const stored = JSON.parse(localStorage.getItem(LS_IDS) || "[]");
    // Stagger bootstrap loads to avoid overwhelming the server.
    stored.forEach((id, i) => {
      setTimeout(() => load(id, region.cc).catch(() => {}), i * 200);
    });
  }, [load, region.cc]);

  useEffect(() => {
    if (activeId) localStorage.setItem(LS_ACTIVE, activeId);
  }, [activeId]);

  const list = Object.values(accounts).sort((a, b) => a.loadedAt - b.loadedAt);
  const active = activeId ? accounts[activeId] : null;

  return {
    list,
    active,
    activeId,
    setActiveId,
    addAccount,
    removeAccount,
    refreshActive,
    region,
    changeRegion,
    loading,
    progress,
    errors,
    anyLoading: Object.keys(loading).length > 0,
  };
}
