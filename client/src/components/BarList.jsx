import React from "react";

// Horizontal bars, sorted by the caller.
export default function BarList({ rows, format = (v) => v, accent = "var(--accent)" }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div className="barlist-row" key={r.label}>
          <div className="barlist-label" title={r.label}>{r.label}</div>
          <div className="barlist-track">
            <div
              className="barlist-fill"
              style={{ width: `${(r.value / max) * 100}%`, background: accent }}
            />
          </div>
          <div className="barlist-value">{format(r.value)}</div>
        </div>
      ))}
      {rows.length === 0 && <div className="muted">No data.</div>}
    </div>
  );
}
