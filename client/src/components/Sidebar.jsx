import React, { useState } from "react";
import Icon from "./Icon.jsx";
import { REGIONS } from "../lib/regions.js";

const NAV = [
  { id: "library", label: "Library", icon: "library" },
  { id: "value", label: "Account Value", icon: "wallet" },
  { id: "insights", label: "Insights", icon: "compass" },
  { id: "prices", label: "Price Tracker", icon: "chart" },
  { id: "family", label: "Family Sharing", icon: "users" },
  { id: "backlog", label: "Backlog", icon: "check" },
];

export default function Sidebar({
  view,
  onView,
  list,
  activeId,
  onActive,
  onAdd,
  onRemove,
  onRefresh,
  refreshing,
  loading,
  progress,
  errors,
  region,
  onRegion,
  watchAlerts = 0,
  themeMode,
  onThemeMode,
  accent,
  onAccent,
}) {
  const THEMES = [
    { id: "dark", label: "Dark" },
    { id: "midnight", label: "Midnight" },
    { id: "light", label: "Light" },
  ];
  const [input, setInput] = useState("");
  const busyKeys = Object.keys(loading);
  const errKeys = Object.keys(errors);

  async function submit(e) {
    e.preventDefault();
    const val = input.trim();
    if (!val) return;
    try {
      await onAdd(val);
      setInput("");
    } catch {
      /* error shown below */
    }
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-logo">
          <Icon name="gamepad" size={22} />
        </span>
        <div>
          <div className="brand-title">Steam Assistant</div>
          <div className="brand-sub">Library companion</div>
        </div>
      </div>

      <nav className="nav">
        {NAV.map((n) => (
          <button
            key={n.id}
            className={`nav-item ${view === n.id ? "active" : ""}`}
            onClick={() => onView(n.id)}
          >
            <Icon name={n.icon} size={19} className="nav-icon" />
            {n.label}
            {n.id === "prices" && watchAlerts > 0 && (
              <span className="nav-badge" title={`${watchAlerts} watched game(s) at a low or target price`}>
                {watchAlerts}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="side-section">
        <div className="side-label">Region</div>
        <div className="region-select">
          <span className="region-flag">{region.flag}</span>
          <select value={region.cc} onChange={(e) => onRegion(e.target.value)}>
            {REGIONS.map((r) => (
              <option key={r.cc} value={r.cc}>
                {r.label} · {r.currency}
              </option>
            ))}
          </select>
          <Icon name="chevron" size={16} className="region-chevron" />
        </div>
      </div>

      <div className="side-section accounts">
        <div className="side-label">
          Accounts
          {list.length > 0 && (
            <button className="refresh-btn" onClick={onRefresh} title="Refresh the active account's prices" disabled={refreshing}>
              <Icon name="compass" size={13} className={refreshing ? "spin" : ""} /> {refreshing ? "…" : "Refresh"}
            </button>
          )}
        </div>
        {list.map((a) => (
          <div
            key={a.steamid}
            className={`account-chip ${activeId === a.steamid ? "active" : ""}`}
            onClick={() => onActive(a.steamid)}
            title={a.profile?.name || a.steamid}
          >
            <img className="chip-avatar" src={a.profile?.staticAvatar || a.profile?.avatar} alt="" />
            <div className="chip-info">
              <div className="chip-name">{a.profile?.name || a.steamid}</div>
              <div className="chip-sub">{a.count} games</div>
            </div>
            <button
              className="chip-remove"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(a.steamid);
              }}
              title="Remove account"
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}

        {busyKeys.map((k) => {
          const p = progress?.[k];
          return (
            <div key={k} className="account-chip loading">
              <div className="chip-avatar placeholder" />
              <div className="chip-info">
                <div className="chip-name">Loading…</div>
                <div className="chip-sub">{p ? `${p.done}/${p.total} games` : k.length > 18 ? k.slice(0, 18) + "…" : k}</div>
              </div>
            </div>
          );
        })}

        <form className="add-account" onSubmit={submit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="SteamID / vanity / URL"
          />
          <button type="submit" title="Add account">
            <Icon name="plus" size={16} />
          </button>
        </form>
        {errKeys.map((k) => (
          <div key={k} className="chip-error">
            {errors[k]}
          </div>
        ))}
      </div>

      <div className="theme-bar">
        <div className="side-label">Theme</div>
        <div className="theme-pills">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={`theme-pill ${themeMode === t.id ? "active" : ""}`}
              onClick={() => onThemeMode(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="accent-row">
          <span>Accent color</span>
          <input
            type="color"
            className="accent-input"
            value={accent}
            onChange={(e) => onAccent(e.target.value)}
            title="Pick the accent / icon color"
          />
        </label>
      </div>

      <div className="sidebar-foot">
        <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">
          Steam API key
        </a>
        <span>·</span>
        <span>{list.length} loaded</span>
      </div>
    </aside>
  );
}
