import React, { useEffect, useMemo, useRef, useState } from "react";
import ProfileHero from "../components/ProfileHero.jsx";
import StatCard from "../components/StatCard.jsx";
import Icon from "../components/Icon.jsx";
import LibraryTable, { COLUMNS } from "../components/LibraryTable.jsx";
import { valueStats, money, hours } from "../lib/stats.js";

const COL_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

const EXPORT_FIELDS = [
  "appid", "name", "publisher", "developer", "priceFormatted", "priceCents",
  "currency", "notOnSteam", "metacritic", "completion", "playtimeHours", "genres", "releaseDate",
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

export default function ValueView({ account, currency = "USD" }) {
  const s = useMemo(() => (account ? valueStats(account.games) : null), [account?.games]);
  const [libOpen, setLibOpen] = useState(false);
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

  if (!account || !s) return null;

  const fmt = (cents) => money(cents, currency);
  const rate = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  const cph = s.costPerHour != null ? rate(s.costPerHour) : "–";

  return (
    <div className="view">
      <ProfileHero
        key={account.steamid}
        profile={account.profile}
        subtitle={`${account.count} games in library`}
      />

      <div className="stat-grid">
        <StatCard
          label="Total library value"
          value={fmt(s.totalValueCents)}
          sub={`${s.pricedCount} priced · ${s.freeCount} free${s.offSteamCount ? ` · ${s.offSteamCount} not sold on Steam` : ""}`}
          accent="var(--accent)"
        />
        <StatCard
          label="At all-time lows"
          value={fmt(s.totalLowValueCents)}
          sub={`${s.lowPricedCount} games with price history`}
          accent="var(--teal)"
        />
        <StatCard
          label="Potential savings"
          value={fmt(s.savingsCents)}
          sub="current − all-time-low value"
          accent="var(--good)"
        />
        <StatCard label="Total time played" value={`${s.totalHours.toLocaleString()} h`} sub={`${s.playedCount} of ${s.totalGames} games opened`} />
        <StatCard
          label="Cost per hour"
          value={cph}
          sub="total value ÷ total hours"
          accent="var(--good)"
        />
        <StatCard
          label="Never opened"
          value={s.neverPlayedCount}
          sub={`${fmt(s.unplayedValueCents)} unplayed`}
          accent="var(--bad)"
        />
      </div>

      <h2 className="section-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        Library
        {!libOpen && account.games.length > 5 && (
          <button className="ghost-btn" onClick={() => setLibOpen(true)} style={{ textTransform: "none", letterSpacing: 0 }}>
            Show all {account.count}
          </button>
        )}
        {libOpen && (
          <button className="ghost-btn" onClick={() => setLibOpen(false)} style={{ textTransform: "none", letterSpacing: 0 }}>
            Show less
          </button>
        )}
      </h2>

      <div className="toolbar">
        <input
          className="filter"
          placeholder="Filter by name, publisher, or genre"
          value={rawQuery}
          onChange={(e) => handleQuery(e.target.value)}
        />
        <span className="muted">
          {games.length} of {account.count}
        </span>
        {libOpen && (
          <div className="export-btns">
            <button className="ghost-btn" onClick={() => exportGames(games, account.profile?.name, "csv")}>
              <Icon name="download" size={14} /> CSV
            </button>
            <button className="ghost-btn" onClick={() => exportGames(games, account.profile?.name, "json")}>
              <Icon name="download" size={14} /> JSON
            </button>
          </div>
        )}
      </div>
      <LibraryTable games={libOpen ? games : games.slice(0, 5)} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />

      <h2 className="section-title">Value highlights</h2>
      <div className="two-col">
        <HighlightTable
          icon="trophy"
          title="Best value"
          subtitle="Lowest cost per hour"
          rows={s.bestValues}
          metric={(g) => <strong className="hl-accent">{rate(g.dollarsPerHour)}/h</strong>}
          sub={(g) => `${fmt(g.priceCents)} · ${hours(g.playtimeHours)}`}
        />
        <HighlightTable
          icon="wallet"
          title="Worst value"
          subtitle="Highest cost per hour"
          rows={s.worstValues}
          metric={(g) => <strong>{rate(g.dollarsPerHour)}/h</strong>}
          sub={(g) => `${fmt(g.priceCents)} · ${hours(g.playtimeHours)}`}
        />
        <HighlightTable
          icon="clock"
          title="Most played"
          subtitle="Most hours on record"
          rows={s.mostPlayed}
          metric={(g) => <strong>{hours(g.playtimeHours)}</strong>}
        />
        <HighlightTable
          icon="bookmark"
          title="Most expensive, never opened"
          subtitle="Priciest games with 0 hours"
          rows={s.priciestUnplayed}
          metric={(g) => <strong>{fmt(g.priceCents)}</strong>}
        />
      </div>
    </div>
  );
}

function HighlightTable({ icon, title, subtitle, rows, metric, sub }) {
  return (
    <div className="panel">
      <div className="panel-head hl-head">
        <span><Icon name={icon} size={15} /> {title}</span>
        <span className="hl-sub">{subtitle}</span>
      </div>
      {rows.length === 0 ? (
        <div className="muted">Not enough data.</div>
      ) : (
        <div className="hl-list">
          {rows.map((g, i) => (
            <a key={g.appid} className="hl-row" href={g.storeUrl} target="_blank" rel="noreferrer">
              <span className="hl-rank">{i + 1}</span>
              {g.iconUrl ? <img className="game-icon" src={g.iconUrl} alt="" loading="lazy" /> : <div className="game-icon placeholder" />}
              <span className="hl-name">{g.name}</span>
              <span className="hl-metric">
                {metric(g)}
                {sub && <span className="hl-metric-sub">{sub(g)}</span>}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
