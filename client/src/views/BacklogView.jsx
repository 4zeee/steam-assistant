import React, { useEffect, useMemo, useState } from "react";
import PageTitle from "../components/PageTitle.jsx";
import StatCard from "../components/StatCard.jsx";
import DonutChart from "../components/DonutChart.jsx";
import Icon from "../components/Icon.jsx";
import { fetchBacklog, saveBacklog } from "../api.js";
import { STATUS_META, autoStatus, effectiveStatus, recentlyPlayedSet } from "../lib/stats.js";

// Fixed slice order for the status donut.
const DONUT_ORDER = ["unplayed", "backlog", "in_progress", "beaten", "completed", "abandoned"];

const ORDER = ["all", "unplayed", "backlog", "in_progress", "beaten", "completed", "abandoned"];
// Statuses that still count as "unfinished" for the time-to-clear rollup.
const UNFINISHED = new Set(["unplayed", "backlog", "in_progress"]);

export default function BacklogView({ account }) {
  const [backlog, setBacklog] = useState({}); // appid -> {status}
  const [statuses, setStatuses] = useState([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState({});

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    setLoading(true);
    fetchBacklog(account.steamid)
      .then((d) => {
        if (cancelled) return;
        setBacklog(d.backlog || {});
        setStatuses(d.statuses || []);
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [account?.steamid]);

  // Merge a patch ({status?} or {hoursToBeat?}) into one game's entry, optimistically.
  async function patchEntry(appid, patch) {
    const prev = backlog[appid];
    setBacklog((b) => {
      const merged = { ...(b[appid] || {}), ...patch };
      if (patch.status === "" || patch.status === null) delete merged.status;
      if (patch.hoursToBeat === "" || patch.hoursToBeat === null) delete merged.hoursToBeat;
      const next = { ...b };
      if (merged.status === undefined && merged.hoursToBeat === undefined) delete next[appid];
      else next[appid] = merged;
      return next;
    });
    setSaving((s) => ({ ...s, [appid]: true }));
    try {
      await saveBacklog(account.steamid, appid, patch);
    } catch {
      setBacklog((b) => {
        const next = { ...b };
        if (prev) next[appid] = prev;
        else delete next[appid];
        return next;
      });
    } finally {
      setSaving((s) => {
        const { [appid]: _, ...rest } = s;
        return rest;
      });
    }
  }
  const setStatus = (appid, status) => patchEntry(appid, { status: status || "" });
  const setHours = (appid, hours) => patchEntry(appid, { hoursToBeat: hours === "" ? null : Number(hours) });
  const toggleBacklog = (appid, isBacklog) => patchEntry(appid, { status: isBacklog ? "" : "backlog" });

  // The player's 10 most-recently-played games drive the "abandoned vs in-progress" call.
  const recentSet = useMemo(() => recentlyPlayedSet(account?.games || [], 10), [account]);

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
  }, [account, backlog, recentSet]);

  const counts = useMemo(() => {
    const c = {};
    (account?.games || []).forEach((g) => {
      const st = effectiveStatus(g, backlog, recentSet);
      c[st] = (c[st] || 0) + 1;
    });
    return c;
  }, [account, backlog, recentSet]);

  const rows = useMemo(() => {
    if (!account) return [];
    const q = query.trim().toLowerCase();
    return account.games
      .filter((g) => (q ? g.name.toLowerCase().includes(q) : true))
      .filter((g) => (filter === "all" ? true : effectiveStatus(g, backlog, recentSet) === filter))
      .sort((a, b) => (b.playtimeForever || 0) - (a.playtimeForever || 0));
  }, [account, backlog, filter, query, recentSet]);

  if (!account) return null;

  return (
    <div className="view">
      <PageTitle icon="check" title={`Backlog — ${account.profile?.name}`}>
        {loading ? <em>Loading saved statuses…</em> : null}
      </PageTitle>

      <div className="stat-grid">
        <StatCard
          label="Time to clear your backlog"
          value={toBeat.count ? `≈ ${toBeat.hours.toLocaleString()} h` : "—"}
          sub={
            toBeat.count
              ? `across ${toBeat.count} unfinished game${toBeat.count !== 1 ? "s" : ""} you've estimated`
              : "add hours-to-beat estimates below to build this total"
          }
          hint="Sum of your hours-to-beat estimates for games still counted as unplayed, backlog, or in progress."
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
        <span className="muted">{rows.length} games</span>
      </div>

      <table className="library">
        <thead>
          <tr>
            <th>Game</th>
            <th className="num">Playtime</th>
            <th>Completion</th>
            <th className="num" title="Your estimate of hours to finish this game">Hrs to beat</th>
            <th title="Status we guessed from playtime and achievements">Detected</th>
            <th title="Your status — defaults to Detected until you change it">Your status</th>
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
                <td className="num">{g.playtimeHours > 0 ? `${g.playtimeHours} h` : <span className="muted">—</span>}</td>
                <td>
                  {g.completion != null ? (
                    <div className="completion">
                      <div className="bar">
                        <div className="bar-fill" style={{ width: `${g.completion}%` }} />
                      </div>
                      <span>{g.completion}%</span>
                    </div>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td className="num">
                  <input
                    className="target-input"
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="—"
                    value={backlog[g.appid]?.hoursToBeat ?? ""}
                    onChange={(e) => setHours(g.appid, e.target.value)}
                    disabled={saving[g.appid]}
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
                        disabled={saving[g.appid]}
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
                      disabled={saving[g.appid]}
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
  );
}
