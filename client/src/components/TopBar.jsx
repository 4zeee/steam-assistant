import React, { useState } from "react";
import Icon from "./Icon.jsx";

export default function TopBar({ onToggleSidebar, onHelp, onFeedback, onSupport, onAddAccount, loading, showSearch, searchQuery, onSearchChange }) {
  const busy = Object.keys(loading || {}).length > 0;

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
        <button className="topbar-link" onClick={onHelp}>
          <Icon name="help" size={16} /> Help
        </button>
        <button className="topbar-link" onClick={onFeedback}>
          <Icon name="send" size={16} /> Feedback
        </button>
        <button className="topbar-support" onClick={onSupport}>
          <Icon name="heart" size={15} /> Support Us
        </button>
      </div>
    </header>
  );
}
