import React from "react";

// Column definitions: how to read the value, how to render it, and whether
// higher values sort "better" (affects the default direction on first click).
export const COLUMNS = [
  {
    key: "name",
    label: "Game",
    type: "text",
    get: (g) => g.name,
    render: (g) => (
      <div className="game-cell">
        {g.iconUrl ? <img className="game-icon" src={g.iconUrl} alt="" loading="lazy" /> : <div className="game-icon placeholder" />}
        <a href={g.storeUrl} target="_blank" rel="noreferrer" className="game-name">
          {g.name}
        </a>
      </div>
    ),
  },
  {
    key: "publisher",
    label: "Publisher",
    type: "text",
    get: (g) => g.publisher,
    render: (g) => g.publisher || <span className="muted">–</span>,
  },
  {
    key: "priceCents",
    label: "Price",
    type: "number",
    get: (g) => g.priceCents,
    render: (g) => g.priceFormatted || <span className="muted">–</span>,
  },
  {
    key: "rating",
    label: "Rating",
    type: "number",
    // Steam review score (% positive) for every game.
    get: (g) => g.reviewPercent,
    render: (g) => <RatingBadge g={g} />,
  },
  {
    key: "completion",
    label: "Completion",
    type: "number",
    get: (g) => g.completion,
    render: (g) =>
      g.completion != null ? (
        <div className="completion" title={`${g.achievementsAchieved}/${g.achievementsTotal} achievements`}>
          <div className="bar">
            <div className="bar-fill" style={{ width: `${g.completion}%` }} />
          </div>
          <span>{g.completion}%</span>
        </div>
      ) : (
        <span className="muted">no achievements</span>
      ),
  },
  {
    key: "playtimeForever",
    label: "Playtime",
    type: "number",
    get: (g) => g.playtimeForever,
    render: (g) => (g.playtimeHours > 0 ? `${g.playtimeHours} h` : <span className="muted">–</span>),
  },
  {
    key: "releaseDate",
    label: "Released",
    type: "text",
    get: (g) => g.releaseDate,
    render: (g) => g.releaseDate || <span className="muted">–</span>,
  },
];

function metaClass(score) {
  if (score >= 75) return "good";
  if (score >= 50) return "ok";
  return "bad";
}

// Steam review score (% positive), colored by threshold, with the label +
// review count in the tooltip.
function RatingBadge({ g }) {
  if (g.reviewPercent == null) return <span className="muted">–</span>;
  return (
    <span
      className={`reviewscore ${metaClass(g.reviewPercent)}`}
      title={`Steam reviews: ${g.reviewLabel || ""}${g.reviewCount ? ` · ${g.reviewCount.toLocaleString()} reviews` : ""}`}
    >
      {g.reviewPercent}%
    </span>
  );
}

export default function LibraryTable({ games, sortKey, sortDir, onSort }) {
  return (
    <div className="table-scroll">
    <table className="library">
      <thead>
        <tr>
          {COLUMNS.map((col) => (
            <th
              key={col.key}
              className={`sortable ${col.type === "number" ? "num" : ""}`}
              onClick={() => onSort(col.key)}
            >
              {col.label}
              <span className="arrow">
                {sortKey === col.key ? (sortDir === "asc" ? "▲" : "▼") : ""}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {games.map((g) => (
          <tr key={g.appid}>
            {COLUMNS.map((col) => (
              <td key={col.key} className={col.type === "number" ? "num" : ""}>
                {col.render(g)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
