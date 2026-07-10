import { useEffect, useState } from "react";

const LS = "steamAssistant.backlog"; // { [steamid]: { [appid]: { status, hoursToBeat } } }
export const STATUSES = ["unplayed", "backlog", "in_progress", "beaten", "completed", "abandoned"];

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(LS)) || {};
  } catch {
    return {};
  }
};

// Per-account backlog stored entirely in the browser (no server state), keyed by
// SteamID. Statuses/hours-to-beat overrides persist locally.
export function useBacklog(steamid) {
  const [store, setStore] = useState(load);
  useEffect(() => localStorage.setItem(LS, JSON.stringify(store)), [store]);

  const backlog = steamid ? store[steamid] || {} : {};

  const patch = (appid, p) => {
    if (!steamid) return;
    setStore((prev) => {
      const acct = { ...(prev[steamid] || {}) };
      const cur = { ...(acct[appid] || {}) };
      if (p.status !== undefined) {
        if (!p.status) delete cur.status;
        else cur.status = p.status;
      }
      if (p.hoursToBeat !== undefined) {
        const h = p.hoursToBeat;
        if (h === null || h === "" || !(Number(h) > 0)) delete cur.hoursToBeat;
        else cur.hoursToBeat = Number(h);
      }
      if (cur.status === undefined && cur.hoursToBeat === undefined) delete acct[appid];
      else acct[appid] = { ...cur, updatedAt: new Date().toISOString() };
      return { ...prev, [steamid]: acct };
    });
  };

  return { backlog, statuses: STATUSES, patch };
}
