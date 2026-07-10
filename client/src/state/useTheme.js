import { useEffect, useState } from "react";

const LS_MODE = "steamAssistant.themeMode";
const LS_ACCENT = "steamAssistant.accent";
const DEFAULT_ACCENT = "#66c0f4";

// #rrggbb -> {r,g,b}
function parse(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function shade(hex, factor) {
  const { r, g, b } = parse(hex);
  return `#${[r, g, b].map((c) => clamp(c * factor).toString(16).padStart(2, "0")).join("")}`;
}
function rgba(hex, a) {
  const { r, g, b } = parse(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

// Manages the color theme (dark / midnight / light) and the accent color, applied
// via CSS custom properties on <html> and persisted to localStorage.
export function useTheme() {
  const [mode, setMode] = useState(() => localStorage.getItem(LS_MODE) || "dark");
  const [accent, setAccent] = useState(() => localStorage.getItem(LS_ACCENT) || DEFAULT_ACCENT);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    localStorage.setItem(LS_MODE, mode);
  }, [mode]);

  useEffect(() => {
    const s = document.documentElement.style;
    const valid = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : DEFAULT_ACCENT;
    s.setProperty("--accent", valid);
    s.setProperty("--accent-strong", shade(valid, 0.82));
    s.setProperty("--accent-glow", rgba(valid, 0.35));
    localStorage.setItem(LS_ACCENT, accent);
  }, [accent]);

  return { mode, setMode, accent, setAccent, resetAccent: () => setAccent(DEFAULT_ACCENT) };
}
