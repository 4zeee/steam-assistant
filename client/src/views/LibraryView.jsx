import React, { useEffect, useMemo, useRef, useState } from "react";
import ProfileHero from "../components/ProfileHero.jsx";
import LibraryTable, { COLUMNS } from "../components/LibraryTable.jsx";
import Icon from "../components/Icon.jsx";

const EXPORT_FIELDS = [
  "appid", "name", "publisher", "developer", "priceFormatted", "priceCents",
  "currency", "metacritic", "completion", "playtimeHours", "genres", "releaseDate",
];

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportGames(games, name, format) {
  const safe = (name || "library").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  if (format === "json") {
    download(`${safe}.json`, JSON.stringify(games, null, 2), "application/json");
    return;
  }
  const esc = (v) => {
    const s = Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [EXPORT_FIELDS.join(",")];
  for (const g of games) rows.push(EXPORT_FIELDS.map((f) => esc(g[f])).join(","));
  download(`${safe}.csv`, rows.join("\n"), "text/csv");
}

const COL_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

export default function LibraryView({ account }) {
  const [rawQuery, setQuery] = useState("");
  const [sortKey, setSortKey] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [query, setDebouncedQuery] = useState("");
  const debounceRef = useRef(null);

  function handleQuery(value) {
    setQuery(value);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(value), 200);
  }
  useEffect(() => () => clearTimeout(debounceRef.current), []);

  function handleSort(key) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(COL_BY_KEY[key]?.type === "number" ? "desc" : "asc");
    }
  }

  const games = useMemo(() => {
    if (!account?.games) return [];
    const col = COL_BY_KEY[sortKey] || COL_BY_KEY.name;
    const q = query.trim().toLowerCase();
    const filtered = q
      ? account.games.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            (g.publisher && g.publisher.toLowerCase().includes(q)) ||
            g.genres.some((genre) => genre.toLowerCase().includes(q)),
        )
      : account.games;

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = col.get(a);
      const bv = col.get(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (col.type === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [account?.games, account?.steamid, sortKey, sortDir, query]);

  if (!account) return null;

  return (
    <div className="view">
      <ProfileHero
        key={account.steamid}
        profile={account.profile}
        subtitle={`${account.count} games in library`}
      />
      <div className="toolbar">
        <input
          className="filter"
          placeholder="Filter by name, publisher, or genre…"
          value={rawQuery}
          onChange={(e) => handleQuery(e.target.value)}
        />
        <span className="muted">
          Showing {games.length} of {account.count} games
        </span>
        <div className="export-btns">
          <button className="ghost-btn" onClick={() => exportGames(games, account.profile?.name, "csv")}>
            <Icon name="download" size={14} /> CSV
          </button>
          <button className="ghost-btn" onClick={() => exportGames(games, account.profile?.name, "json")}>
            <Icon name="download" size={14} /> JSON
          </button>
        </div>
      </div>
      <LibraryTable games={games} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
    </div>
  );
}
