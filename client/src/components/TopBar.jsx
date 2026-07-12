import React, { useState } from "react";
import Icon from "./Icon.jsx";
import SettingsPanel from "./SettingsPanel.jsx";

export default function TopBar({ onToggleSidebar, onFeedback, onSupport, onAddAccount, loading, showSearch, searchQuery, onSearchChange, themeMode, onThemeMode, accent, onAccent }) {
  const busy = Object.keys(loading || {}).length > 0;
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const val = (searchQuery || "").trim();
    if (!val) return;
    try {
      await onAddAccount(val);
    } catch {
      /* error shown in sidebar */
    }
  }

  return (
    <header className="topbar">
      <button className="topbar-toggle" onClick={onToggleSidebar} title="Toggle menu">
        <Icon name="menu" size={20} />
      </button>
      <div className="topbar-brand">Ludus</div>
      <div className={`topbar-search-wrap ${showSearch ? "topbar-search-visible" : ""}`}>
        <form className="topbar-search" onSubmit={submit}>
          <Icon name="search" size={15} className="topbar-search-icon" />
          <input
            value={searchQuery || ""}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Add account – SteamID / vanity / URL"
            className="topbar-search-input"
            disabled={busy}
          />
          {searchQuery && (
            <button type="button" className="topbar-search-clear" onClick={() => onSearchChange("")}>
              <Icon name="x" size={13} />
            </button>
          )}
        </form>
      </div>
      <div className="topbar-actions">
        <button className="topbar-link" onClick={onFeedback}>
          <Icon name="send" size={16} /> Feedback
        </button>
        <button className="topbar-support" onClick={onSupport}>
          <Icon name="heart" size={15} /> Support Us
        </button>
        <div className="topbar-settings-wrap">
          <button
            className={`topbar-settings-btn ${settingsOpen ? "active" : ""}`}
            onClick={() => setSettingsOpen((o) => !o)}
            title="Settings"
          >
            <Icon name="gear" size={18} />
          </button>
          {settingsOpen && (
            <SettingsPanel
              themeMode={themeMode}
              onThemeMode={onThemeMode}
              accent={accent}
              onAccent={onAccent}
              onClose={() => setSettingsOpen(false)}
            />
          )}
        </div>
      </div>
    </header>
  );
}
