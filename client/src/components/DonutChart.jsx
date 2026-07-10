import React, { useState } from "react";

// Part-to-whole donut. Segments: [{ key, label, value, color }]. Hovering a slice
// (or legend row) highlights it and shows its detail in the center; otherwise the
// center shows the total. Legend keeps identity off color-alone.
export default function DonutChart({ segments, total, unit = "games", size = 190, thickness = 26 }) {
  const [active, setActive] = useState(null);
  const shown = segments.filter((s) => s.value > 0);
  const r = (size - thickness) / 2;
  const cx = size / 2;
  const C = 2 * Math.PI * r;
  const gap = shown.length > 1 ? 2 : 0;

  let offset = 0;
  const arcs = shown.map((s) => {
    const frac = total > 0 ? s.value / total : 0;
    const len = Math.max(0, frac * C - gap);
    const arc = { ...s, len, dashArray: `${len} ${C - len}`, dashOffset: -offset, frac };
    offset += frac * C;
    return arc;
  });

  const center = active
    ? { big: active.value, small: `${active.label} · ${Math.round((active.value / total) * 100)}%` }
    : { big: total, small: `total ${unit}` };

  return (
    <div className="donut">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="donut-svg">
        <g transform={`rotate(-90 ${cx} ${cx})`}>
          {arcs.map((a) => (
            <circle
              key={a.key}
              cx={cx}
              cy={cx}
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={active && active.key !== a.key ? thickness - 6 : thickness}
              strokeDasharray={a.dashArray}
              strokeDashoffset={a.dashOffset}
              opacity={active && active.key !== a.key ? 0.4 : 1}
              className="donut-arc"
              onMouseEnter={() => setActive(a)}
              onMouseLeave={() => setActive(null)}
            />
          ))}
        </g>
        <text x={cx} y={cx - 4} textAnchor="middle" className="donut-total">{center.big}</text>
        <text x={cx} y={cx + 16} textAnchor="middle" className="donut-sub">{center.small}</text>
      </svg>

      <div className="donut-legend">
        {shown.map((s) => (
          <div
            key={s.key}
            className={`donut-legend-row ${active && active.key === s.key ? "active" : ""}`}
            onMouseEnter={() => setActive(s)}
            onMouseLeave={() => setActive(null)}
          >
            <span className="donut-dot" style={{ background: s.color }} />
            <span className="donut-legend-label">{s.label}</span>
            <span className="donut-legend-val">{s.value}</span>
            <span className="donut-legend-pct">{total > 0 ? Math.round((s.value / total) * 100) : 0}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
