import React, { useMemo, useState } from "react";
import PageTitle from "../components/PageTitle.jsx";
import StatCard from "../components/StatCard.jsx";
import DonutChart from "../components/DonutChart.jsx";
import Icon from "../components/Icon.jsx";
import { useBacklog } from "../state/useBacklog.js";
import { STATUS_META, autoStatus, effectiveStatus, recentlyPlayedSet } from "../lib/stats.js";

// Fixed slice order for the status donut.
const DONUT_ORDER = ["unplayed", "abandoned", "in_progress", "beaten", "completed", "backlog"];

const ORDER = ["all", "unplayed", "abandoned", "in_progress", "beaten", "completed", "backlog"];
// Statuses that still count as "unfinished" for the time-to-clear rollup.
const UNFINISHED = new Set(["unplayed", "backlog", "in_progress"]);

export default function BacklogView({ account }) {
  const { backlog, statuses, patch } = useBacklog(account?.steamid);
  const [filter, setFilter] = useState("all");
  const [ratingFilter, setRatingFilter] = useState("any");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "playtime", dir: "desc" });

  const setStatus = (appid, status) => patch(appid, { status: status || "" });
  const setHours = (appid, hours) => patch(appid, { hoursToBeat: hours === "" ? null : Number(hours) });
  const toggleBacklog = (appid, isBacklog) => patch(appid, { status: isBacklog ? "" : "backlog" });

  // The player's 10 most-recently-played games drive the "abandoned vs in-progress" call.
  const recentSet = useMemo(() => recentlyPlayedSet(account?.games || [], 10), [account?.games]);

  // Rollup: total hours to clear everything still unfinished (with an estimate set).
  const toBeat = useMemo(() => {
    let hours = 0;
    let count = 0;
    (account?.games || []).forEach((g) => {
      const h = backlog[g.appid]?.hoursToBeat;
      if (h && UNFINISHED.has(effectiveStatus(g, backlog, recentSet))) {
        hours += h;
        count += 1;
      }
    });
    return { hours: Math.round(hours), count };
  }, [account?.games, backlog, recentSet]);

  const counts = useMemo(() => {
    const c = {};
    (account?.games || []).forEach((g) => {
      const st = effectiveStatus(g, backlog, recentSet);
      c[st] = (c[st] || 0) + 1;
    });
    return c;
  }, [account?.games, backlog, recentSet]);

  const STATUS_ORDER = { unplayed: 0, abandoned: 1, in_progress: 2, beaten: 3, completed: 4, backlog: 5 };

  const rows = useMemo(() => {
    if (!account) return [];
    const q = query.trim().toLowerCase();
    const list = account.games
      .filter((g) => (q ? g.name.toLowerCase().includes(q) : true))
      .filter((g) => (filter === "all" ? true : effectiveStatus(g, backlog, recentSet) === filter))
      .filter((g) => {
        if (ratingFilter === "any") return true;
        const pct = g.reviewPercent;
        if (pct == null) return false;
        switch (ratingFilter) {
          case "overwhelmingly": return pct >= 95;
          case "very": return pct >= 80 && pct < 95;
          case "mostly": return pct >= 70 && pct < 80;
          case "mixed": return pct >= 40 && pct < 70;
          case "negative": return pct < 40;
          default: return true;
        }
      });

    const getVal = (g) => {
      const auto = autoStatus(g, recentSet);
      const override = backlog[g.appid]?.status;
      const eff = override || auto;
      switch (sort.key) {
        case "status": return STATUS_ORDER[eff] ?? 99;
        case "playtime": return g.playtimeForever || 0;
        case "completion": return g.completion ?? -1;
        default: return g.playtimeForever || 0;
      }
    };

    return list.sort((a, b) => {
      const av = getVal(a), bv = getVal(b);
      if (typeof av === "string") return sort.dir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      return sort.dir === "asc" ? av - bv : bv - av;
    });
  }, [account?.games, backlog, filter, ratingFilter, query, recentSet, sort]);

  if (!account) return null;

  const cycleSort = (key) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "status" ? "asc" : "desc" }
    );
  };

  const sortArrow = (key) => sort.key === key ? (sort.dir === "asc" ? " ↑" : " ↓") : "";

  return (
    <div className="view">
      <PageTitle icon="check" title={`Backlog: ${account.profile?.name}`} />

      <div className="stat-grid">
        <StatCard
          label="Time to clear"
          value={toBeat.count ? `≈ ${toBeat.hours.toLocaleString()} h` : "–"}
          sub={
            toBeat.count
              ? `across ${toBeat.count} unfinished game${toBeat.count !== 1 ? "s" : ""}`
              : "add hours-to-beat estimates below"
          }
          accent="var(--accent)"
        />
        <StatCard label="Completed" value={counts.completed || 0} sub="100% or marked done" accent="var(--good)" />
        <StatCard label="Still unfinished" value={(counts.unplayed || 0) + (counts.backlog || 0) + (counts.in_progress || 0)} sub="unplayed + backlog + in progress" />
      </div>

      <h2 className="section-title">Status breakdown</h2>
      <div className="panel">
        <DonutChart
          segments={DONUT_ORDER.map((k) => ({ key: k, label: STATUS_META[k].label, value: counts[k] || 0, color: STATUS_META[k].color }))}
          total={account.count}
        />
      </div>

      <div className="status-tabs">
        {ORDER.map((st) => (
          <button
            key={st}
            className={`status-tab ${filter === st ? "active" : ""}`}
            onClick={() => setFilter(st)}
            style={st !== "all" ? { "--dot": STATUS_META[st]?.color } : undefined}
          >
            {st !== "all" && <span className="dot" />}
            {st === "all" ? "All" : STATUS_META[st].label}
            <span className="count">{st === "all" ? account.count : counts[st] || 0}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <input
          className="filter"
          placeholder="Filter by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="filter-select"
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
        >
          <option value="any">Any rating</option>
          <option value="overwhelmingly">Overwhelmingly Positive (95%+)</option>
          <option value="very">Very Positive (80–94%)</option>
          <option value="mostly">Mostly Positive (70–79%)</option>
          <option value="mixed">Mixed (40–69%)</option>
          <option value="negative">Negative (&lt;40%)</option>
        </select>
        <span className="muted">{rows.length} games</span>
      </div>

      <div className="table-scroll">
      <table className="library">
        <thead>
          <tr>
            <th>Game</th>
            <th className={`num sortable${sort.key === "playtime" ? " sorted" : ""}`} onClick={() => cycleSort("playtime")}>Playtime{sortArrow("playtime")}</th>
            <th className={`sortable${sort.key === "completion" ? " sorted" : ""}`} onClick={() => cycleSort("completion")}>Completion{sortArrow("completion")}</th>
            <th className="num" title="Hours to finish">Hrs to beat</th>
            <th title="Auto-detected status">Detected</th>
            <th className={`sortable${sort.key === "status" ? " sorted" : ""}`} onClick={() => cycleSort("status")}>Your status{sortArrow("status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => {
            const auto = autoStatus(g, recentSet);
            const override = backlog[g.appid]?.status;
            const eff = override || auto;
            const meta = STATUS_META[eff];
            const isBacklog = override === "backlog";
            return (
              <tr key={g.appid}>
                <td>
                  <div className="game-cell">
                    {g.iconUrl ? (
                      <img className="game-icon" src={g.iconUrl} alt="" loading="lazy" />
                    ) : (
                      <div className="game-icon placeholder" />
                    )}
                    <a href={g.storeUrl} target="_blank" rel="noreferrer" className="game-name">
                      {g.name}
                    </a>
                  </div>
                </td>
                <td className="num">{g.playtimeHours > 0 ? `${g.playtimeHours} h` : <span className="muted">–</span>}</td>
                <td>
                  {g.completion != null ? (
                    <div className="completion">
                      <div className="bar">
                        <div className="bar-fill" style={{ width: `${g.completion}%` }} />
                      </div>
                      <span>{g.completion}%</span>
                    </div>
                  ) : (
                    <span className="muted">–</span>
                  )}
                </td>
                <td className="num">
                  <input
                    className="target-input"
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="–"
                    value={backlog[g.appid]?.hoursToBeat ?? ""}
                    onChange={(e) => setHours(g.appid, e.target.value)}
                  />
                </td>
                <td>
                  <span className="status-badge" style={{ background: STATUS_META[auto].color }}>
                    {STATUS_META[auto].label}
                  </span>
                </td>
                <td>
                  <div className="status-cell">
                    <div className="status-select-wrap" style={{ borderColor: meta.color }}>
                      <span className="dot" style={{ background: meta.color }} />
                      <select
                        className="status-select"
                        value={isBacklog ? "" : override || ""}
                        onChange={(e) => setStatus(g.appid, e.target.value)}
                      >
                        <option value="">
                          {isBacklog ? `Backlog (detected: ${STATUS_META[auto].label})` : `Auto (${STATUS_META[auto].label})`}
                        </option>
                        {statuses
                          .filter((st) => st !== "backlog")
                          .map((st) => (
                            <option key={st} value={st}>
                              {STATUS_META[st]?.label || st}
                            </option>
                          ))}
                      </select>
                    </div>
                    <button
                      className={`backlog-btn ${isBacklog ? "on" : ""}`}
                      onClick={() => toggleBacklog(g.appid, isBacklog)}
                      title={isBacklog ? "Remove from backlog" : "Add to backlog"}
                    >
                      <Icon name="bookmark" size={14} />
                      {isBacklog ? "In backlog" : "Backlog"}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
