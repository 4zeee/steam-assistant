import React from "react";

export default function StatCard({ label, value, sub, accent, hint }) {
  return (
    <div className="stat-card" title={hint || undefined}>
      <div className="stat-label">
        {label}
        {hint && <span className="stat-info" aria-hidden="true">ⓘ</span>}
      </div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
