import React, { useEffect, useRef } from "react";

const THEMES = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
];

export default function SettingsPanel({ themeMode, onThemeMode, accent, onAccent, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    function onDown(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  return (
    <div className="settings-panel" ref={ref}>
      <div className="settings-section">
        <div className="settings-label">Appearance</div>
        <div className="settings-row">
          <span className="settings-field-label">Theme</span>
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
        </div>
        <div className="settings-row">
          <span className="settings-field-label">Accent</span>
          <input
            type="color"
            className="accent-input"
            value={accent}
            onChange={(e) => onAccent(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
