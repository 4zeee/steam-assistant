import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";

// ⌘K / Ctrl-K global search over the active account's library. Selecting a game
// jumps to the Price Tracker and loads its price report.
export default function CommandPalette({ open, onClose, games, onPick }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return games.slice(0, 8);
    return games.filter((g) => g.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, games]);

  useEffect(() => setActive(0), [q]);
  if (!open) return null;

  function onKeyDown(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && results[active]) { onPick(results[active]); }
    else if (e.key === "Escape") { onClose(); }
  }

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search your games — jump to price history…"
          />
          <span className="cmdk-hint">esc</span>
        </div>
        <div className="cmdk-results">
          {results.length === 0 && <div className="cmdk-empty">No games match.</div>}
          {results.map((g, i) => (
            <button
              key={g.appid}
              className={`cmdk-row ${i === active ? "active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => onPick(g)}
            >
              {g.iconUrl ? <img src={g.iconUrl} alt="" /> : <div className="cmdk-noimg" />}
              <span className="cmdk-name">{g.name}</span>
              <Icon name="chart" size={14} className="cmdk-go" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
