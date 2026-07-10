import React, { useMemo, useRef, useState } from "react";

// Single-series step line of price over time. Prices hold until the next change,
// so a step (not a slope) is the honest mark. Recessive axes, hover crosshair +
// tooltip, and a directly-labeled all-time-low point.
const W = 960;
const H = 320;
const M = { top: 18, right: 20, bottom: 30, left: 56 };

export default function PriceChart({ history, currency = "USD", nowLabel = "now" }) {
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);

  const model = useMemo(() => {
    const pts = (history || [])
      .map((p) => ({ t: new Date(p.t).getTime(), v: p.amount, cut: p.cut }))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
      .sort((a, b) => a.t - b.t);
    if (pts.length < 2) return null;

    // Extend the last known price to "now" so the line reaches the right edge.
    const now = Date.now();
    const ext = pts[pts.length - 1].t < now ? [...pts, { t: now, v: pts[pts.length - 1].v, cut: pts[pts.length - 1].cut }] : pts;

    const tMin = ext[0].t;
    const tMax = ext[ext.length - 1].t;
    const vMax = Math.max(...ext.map((p) => p.v)) * 1.12 || 1;
    const iw = W - M.left - M.right;
    const ih = H - M.top - M.bottom;
    const x = (t) => M.left + ((t - tMin) / (tMax - tMin || 1)) * iw;
    const y = (v) => M.top + ih - (v / vMax) * ih;

    // Step path: horizontal hold, then vertical jump at each change.
    let d = `M ${x(ext[0].t)} ${y(ext[0].v)}`;
    for (let i = 1; i < ext.length; i++) {
      d += ` L ${x(ext[i].t)} ${y(ext[i - 1].v)} L ${x(ext[i].t)} ${y(ext[i].v)}`;
    }
    const area = `${d} L ${x(tMax)} ${M.top + ih} L ${x(tMin)} ${M.top + ih} Z`;

    const minPt = ext.reduce((m, p) => (p.v < m.v ? p : m), ext[0]);

    // Year ticks
    const years = [];
    const y0 = new Date(tMin).getFullYear();
    const y1 = new Date(tMax).getFullYear();
    const stepY = Math.ceil((y1 - y0 + 1) / 8) || 1;
    for (let yr = y0; yr <= y1; yr += stepY) years.push({ yr, px: x(new Date(`${yr}-01-01`).getTime()) });

    // Price ticks
    const priceTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: vMax * f, py: y(vMax * f) }));

    return { ext, x, y, d, area, minPt, years, priceTicks, tMin, tMax, iw, ih };
  }, [history]);

  const fmt = (v) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(v);
  const fmtDate = (t) =>
    new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

  if (!model) {
    return <div className="chart-empty muted">Not enough price history to chart.</div>;
  }

  function onMove(e) {
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    // nearest point at or before cursor (step semantics)
    let idx = 0;
    for (let i = 0; i < model.ext.length; i++) {
      if (model.x(model.ext[i].t) <= svgX) idx = i;
    }
    setHover(idx);
  }

  const hp = hover != null ? model.ext[hover] : null;
  const hx = hp ? model.x(hp.t) : 0;
  const hy = hp ? model.y(hp.v) : 0;

  return (
    <div className="price-chart">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="pcFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* grid + price ticks */}
        {model.priceTicks.map((t, i) => (
          <g key={i}>
            <line x1={M.left} y1={t.py} x2={W - M.right} y2={t.py} className="chart-grid" />
            <text x={M.left - 8} y={t.py + 4} className="chart-tick" textAnchor="end">{fmt(t.v)}</text>
          </g>
        ))}
        {/* year ticks */}
        {model.years.map((yt, i) => (
          <text key={i} x={yt.px} y={H - 10} className="chart-tick" textAnchor="middle">{yt.yr}</text>
        ))}

        <path d={model.area} fill="url(#pcFill)" className="chart-area" />
        <path d={model.d} className="chart-line" pathLength="1" />

        {/* all-time low marker + direct label */}
        <circle cx={model.x(model.minPt.t)} cy={model.y(model.minPt.v)} r="4.5" className="chart-low-dot" />
        <text
          x={model.x(model.minPt.t)}
          y={model.y(model.minPt.v) - 10}
          className="chart-low-label"
          textAnchor="middle"
        >
          low {fmt(model.minPt.v)}
        </text>

        {/* hover crosshair + marker */}
        {hp && (
          <g>
            <line x1={hx} y1={M.top} x2={hx} y2={H - M.bottom} className="chart-crosshair" />
            <circle cx={hx} cy={hy} r="4" className="chart-hover-dot" />
          </g>
        )}
      </svg>

      {hp && (
        <div
          className="chart-tooltip"
          style={{ left: `${(hx / W) * 100}%`, top: `${(hy / H) * 100}%` }}
        >
          <div className="ct-price">{fmt(hp.v)}{hp.cut > 0 && <span className="ct-cut"> −{hp.cut}%</span>}</div>
          <div className="ct-date">{hover === model.ext.length - 1 ? nowLabel : fmtDate(hp.t)}</div>
        </div>
      )}
    </div>
  );
}
