import { useEffect, useMemo, useState } from "react";
import { fetchBulkPrices } from "../api.js";

// Fetch current price / all-time low / MSRP for the whole watchlist in ONE
// batched request, and derive how many are "alerting" (at/below all-time low or
// the user's target). Returns prices keyed by watchlist item key.
export function useWatchlistPrices(items, country) {
  const [prices, setPrices] = useState({}); // key -> { currentCents, lowCents, msrpCents, currency }

  const keySig = items.map((i) => i.key).join(",");

  useEffect(() => {
    let cancelled = false;
    if (!items.length) {
      setPrices({});
      return;
    }
    fetchBulkPrices(items.map((i) => ({ appid: i.appid, id: i.id })), country)
      .then((p) => !cancelled && setPrices(p))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [keySig, country]);

  const alertCount = useMemo(() => {
    return items.reduce((n, it) => {
      const p = prices[it.key];
      if (!p) return n;
      const cur = p.currentCents;
      const target = it.target != null ? Math.round(it.target * 100) : null;
      const hit = cur != null && ((p.lowCents != null && cur <= p.lowCents) || (target != null && cur <= target));
      return hit ? n + 1 : n;
    }, 0);
  }, [items, prices]);

  return { prices, alertCount };
}
