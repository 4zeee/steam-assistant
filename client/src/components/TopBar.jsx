import React from "react";
import Icon from "./Icon.jsx";

export default function TopBar({ onToggleSidebar, onHelp, onFeedback, onSupport }) {
  return (
    <header className="topbar">
      <button className="topbar-toggle" onClick={onToggleSidebar} title="Toggle menu">
        <Icon name="menu" size={20} />
      </button>
      <div className="topbar-brand">Steam Assistant</div>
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
