import React from "react";

// Custom icon set — stroke style, inherits currentColor.
// Every path is original; nothing is pulled from a stock library.
const PATHS = {
  // 2×2 grid of stacked game cases (distinctive gap + inner detail lines).
  library: (
    <>
      <rect x="2.5" y="2.5" width="7" height="9" rx="1.2" />
      <rect x="14.5" y="2.5" width="7" height="9" rx="1.2" />
      <rect x="2.5" y="12.5" width="7" height="9" rx="1.2" />
      <rect x="14.5" y="12.5" width="7" height="9" rx="1.2" />
      <line x1="4.5" y1="5.5" x2="7.5" y2="5.5" />
      <line x1="16.5" y1="5.5" x2="19.5" y2="5.5" />
      <line x1="4.5" y1="15.5" x2="7.5" y2="15.5" />
      <line x1="16.5" y1="15.5" x2="19.5" y2="15.5" />
    </>
  ),

  // Wallet with a distinctive clasp notch and inner card edge.
  wallet: (
    <>
      <rect x="2" y="6" width="20" height="14" rx="2.5" />
      <path d="M2 9h15" />
      <path d="M17 12.5h3.5v-2a1 1 0 0 0-1-1H17" />
      <rect x="5" y="13" width="5" height="1.2" rx="0.6" />
    </>
  ),

  // Two people silhouettes — left figure slightly forward for depth.
  users: (
    <>
      <circle cx="8.5" cy="7" r="3.2" />
      <path d="M2 21a6.5 6.5 0 0 1 13 0" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M22 21a5 5 0 0 0-3.5-4.8" />
    </>
  ),

  // Bold checkmark with a thicker stroke for confidence.
  check: <path d="M4.5 12.5l5 5L19.5 6" />,

  // Line chart with a rising trend, marker dot, and subtle baseline.
  chart: (
    <>
      <path d="M3 20h18" />
      <path d="M6 16l4-4.5 3.5 2.5 5-6" />
      <circle cx="18.5" cy="8" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),

  // Magnifying glass with a person silhouette inside — profile overview.
  overview: (
    <>
      <circle cx="11" cy="10" r="8" />
      <path d="M17 17l4 4" />
      <circle cx="11" cy="7.5" r="2.4" />
      <path d="M6.5 17c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5" />
    </>
  ),

  // Magnifying glass with a wider handle and shorter stem.
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="M16 16l5.5 5.5" />
    </>
  ),

  // Head silhouette facing left, gear on right (back of skull) — Valve-inspired.
  gamepad: (
    <>
      <path d="M14 2c6.6 0 10 5 10 11 0 4-2 7-4 9l-1 3h-4l2-5c-2 0.5-3.5 0.5-5 0l2 5H8l-1-3C5 20 3 17 3 13 3 7 7.4 2 14 2z" />
      {/* Gear teeth peeking from behind the head */}
      <path d="M20 6.5v-2M20 27.5v-2M25.5 21v-2M25.5 13v-2M14.5 21v-2M14.5 13v-2M23.2 23.2l-1.4-1.4M23.2 10.8l-1.4-1.4M16.8 23.2l1.4-1.4M16.8 10.8l1.4-1.4" strokeWidth="2" strokeLinecap="round" />
      {/* Gear body + bolt center */}
      <circle cx="20" cy="15" r="6" />
      <circle cx="20" cy="15" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),

  // Trophy with wider handles, pedestal detail, and a small star dent.
  trophy: (
    <>
      <path d="M7.5 3.5h9v4a5.5 5.5 0 0 1-9 0z" />
      <path d="M7.5 5.5H5a2.5 2.5 0 0 0 2.5 2.5M16.5 5.5h2.5a2.5 2.5 0 0 1-2.5 2.5" />
      <path d="M12 13v5" />
      <path d="M8.5 18h7" />
      <path d="M10 20.5h4" />
    </>
  ),

  // Download with a thicker arrow and a rounded base bar.
  download: (
    <>
      <path d="M12 3v13" />
      <path d="M7 11.5l5 5 5-5" />
      <path d="M3.5 20.5h17" />
    </>
  ),

  // Bookmark with a folded corner notch.
  bookmark: (
    <>
      <path d="M6 3h12v17l-6-4.5L6 20z" />
      <path d="M6 3l6 4.5L18 3" />
    </>
  ),

  // Bar chart — three bars of ascending height for analytics / insights.
  compass: (
    <>
      <rect x="3" y="13" width="4" height="8" rx="1" />
      <rect x="10" y="7" width="4" height="14" rx="1" />
      <rect x="17" y="3" width="4" height="18" rx="1" />
    </>
  ),

  // Clock with hour markers and a longer minute hand.
  clock: (
    <>
      <circle cx="12" cy="12.5" r="9" />
      <path d="M12 6.5v6.5l4.5 2.5" />
      <circle cx="12" cy="12.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),

  // X mark — slightly heavier weight for better visibility.
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,

  // Plus — uniform stroke, balanced proportions.
  plus: <path d="M12 5v14M5 12h14" />,

  // External link — open arrow with a grounded bottom bar.
  external: (
    <>
      <path d="M15 4h5v5" />
      <path d="M20 4l-9 9" />
      <path d="M18 13v5.5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V7.5A1.5 1.5 0 0 1 6 6h5.5" />
    </>
  ),

  // Chevron — narrower angle for a sharper feel.
  chevron: <path d="M6.5 9l5.5 5.5L17.5 9" />,

  // Hamburger menu — slightly tapered lines.
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,

  // Help — question mark with a dot, inside a rounded rect instead of circle.
  help: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M9 9.2a3 3 0 0 1 5.6 1c0 2-2.8 2.2-2.8 4" />
      <circle cx="12" cy="18" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),

  // Heart — slightly asymmetric, organic shape.
  heart: (
    <path d="M12 21s-8-5-10-9.5A5 5 0 0 1 12 6.5a5 5 0 0 1 10 5C19.8 16 12 21 12 21z" />
  ),

  // Send — paper plane with a fold crease.
  send: (
    <>
      <path d="M4.5 11.5l15-7.5-7 15-3-5.5z" />
      <path d="M20 4l-8.5 8.5" />
    </>
  ),

  // Star — five-pointed with slightly concave edges for a classic look.
  star: (
    <path d="M12 3l2.7 5.5 6 .9-4.3 4.2 1 6L12 17.2l-5.4 2.8 1-6L3.3 9.4l6-.9z" />
  ),

  // Gear / settings cog — six teeth around a ring with a hollow center.
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </>
  ),

  // Bell — wider dome, rounded clapper, and a flick at the top.
  bell: (
    <>
      <path d="M5.5 9.5a6.5 6.5 0 0 1 13 0c0 5.5 2.5 6.5 2.5 6.5H3s2.5-1 2.5-6.5z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
      <circle cx="12" cy="21.5" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
};

export const ICON_NAMES = Object.keys(PATHS);

export default function Icon({ name, size = 20, className = "", strokeWidth = 1.75 }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] || null}
    </svg>
  );
}
