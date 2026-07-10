import { useCallback, useEffect, useRef, useState } from "react";

const LS_ENABLED = "steamAssistant.alertsEnabled";
const money = (cents, currency = "USD") =>
  cents == null ? "" : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

// Fires a desktop notification when a watched game newly reaches its target price
// or all-time low. `prices` is the watchlist price map keyed by item key.
export function useNotifications(items, prices) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem(LS_ENABLED) === "1");
  const notified = useRef(new Set());

  const toggle = useCallback(async () => {
    if (enabled) {
      setEnabled(false);
      localStorage.setItem(LS_ENABLED, "0");
      return;
    }
    let perm = typeof Notification !== "undefined" ? Notification.permission : "denied";
    if (perm === "default") perm = await Notification.requestPermission();
    if (perm === "granted") {
      setEnabled(true);
      localStorage.setItem(LS_ENABLED, "1");
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const it of items) {
      const p = prices[it.key];
      if (!p || p.currentCents == null) continue;
      const target = it.target != null ? Math.round(it.target * 100) : null;
      const atLow = p.lowCents != null && p.currentCents <= p.lowCents;
      const belowTarget = target != null && p.currentCents <= target;
      if (atLow || belowTarget) {
        if (!notified.current.has(it.key)) {
          notified.current.add(it.key);
          try {
            new Notification(`${it.title || "A watched game"} — ${atLow ? "all-time low!" : "below your target!"}`, {
              body: `Now ${money(p.currentCents, p.currency)}`,
            });
          } catch {
            /* ignore */
          }
        }
      } else {
        notified.current.delete(it.key); // reset so the next drop notifies again
      }
    }
  }, [items, prices, enabled]);

  return { enabled, toggle };
}
