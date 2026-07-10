import React, { useState } from "react";
import StatCard from "../components/StatCard.jsx";
import PageTitle from "../components/PageTitle.jsx";
import { familyStats, newGamesIfAdded, compareAccounts, money } from "../lib/stats.js";

export default function FamilyView({ list, currency = "USD" }) {
  // NOTE: keep all hooks above any early return (rules of hooks). The stat
  // computations below are plain calls, cheap for a handful of accounts.
  const [candidateId, setCandidateId] = useState(null);
  const [cmpA, setCmpA] = useState(0);
  const [cmpB, setCmpB] = useState(1);
  const fmt = (cents) => money(cents, currency);

  if (list.length === 0) return null;

  if (list.length === 1) {
    return (
      <div className="view">
        <PageTitle icon="users" title="Family Sharing" />
        <div className="empty-panel">
          <p>Only one account is loaded.</p>
          <p className="muted">
            Add more accounts from the sidebar to see merged family-library stats,
            overlap, and how many new games each member contributes.
          </p>
        </div>
      </div>
    );
  }

  // Family = all loaded accounts EXCEPT the candidate being evaluated.
  const candidate = candidateId ? list.find((a) => a.steamid === candidateId) : null;
  const familyMembers = candidate
    ? list.filter((a) => a.steamid !== candidateId)
    : list;

  const stats = familyStats(familyMembers);
  const fullStats = familyStats(list);
  const added = candidate ? newGamesIfAdded(candidate.games, stats.unionAppIds) : null;

  return (
    <div className="view">
      <PageTitle icon="users" title="Family Sharing" />

      <div className="stat-grid">
        <StatCard label="Unique games in family" value={fullStats.uniqueGames} sub="playable across the family" accent="var(--accent)" />
        <StatCard label="Shared / duplicate titles" value={fullStats.sharedTitles} sub={`${fullStats.duplicateGames} redundant copies`} />
        <StatCard label="Combined value" value={fmt(fullStats.combinedValueCents)} sub="unique titles, current prices" accent="var(--good)" />
        <StatCard label="Combined playtime" value={`${fullStats.combinedHours.toLocaleString()} h`} sub="all members" />
      </div>

      <h2 className="section-title">Contribution by member</h2>
      <table className="library compact">
        <thead>
          <tr>
            <th>Member</th>
            <th className="num">Owned</th>
            <th className="num">Unique to them</th>
            <th className="num">Share of family</th>
          </tr>
        </thead>
        <tbody>
          {fullStats.perAccount.map((a) => (
            <tr key={a.steamid}>
              <td>
                <div className="game-cell">
                  {a.avatar && <img className="game-icon" src={a.avatar} alt="" />}
                  {a.name}
                </div>
              </td>
              <td className="num">{a.total}</td>
              <td className="num">{a.unique}</td>
              <td className="num">
                {((a.unique / fullStats.uniqueGames) * 100).toFixed(1)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section-title">Compare two accounts</h2>
      <div className="toolbar">
        <select className="filter" value={cmpA} onChange={(e) => setCmpA(Number(e.target.value))}>
          {list.map((a, i) => <option key={a.steamid} value={i}>{a.profile?.name || a.steamid}</option>)}
        </select>
        <span className="muted">vs</span>
        <select className="filter" value={cmpB} onChange={(e) => setCmpB(Number(e.target.value))}>
          {list.map((a, i) => <option key={a.steamid} value={i}>{a.profile?.name || a.steamid}</option>)}
        </select>
      </div>
      {cmpA !== cmpB && (() => {
        const A = list[cmpA], B = list[cmpB];
        const c = compareAccounts(A, B);
        const nameA = A.profile?.name || "A", nameB = B.profile?.name || "B";
        return (
          <>
            <div className="stat-grid">
              <StatCard label="Games in common" value={c.commonCount} sub="owned by both" accent="var(--accent)" />
              <StatCard label={`Only ${nameA}`} value={c.aOnly.length} sub={`${fmt(c.aValueCents)} · ${c.aHours.toLocaleString()} h played`} />
              <StatCard label={`Only ${nameB}`} value={c.bOnly.length} sub={`${fmt(c.bValueCents)} · ${c.bHours.toLocaleString()} h played`} />
            </div>
            <table className="library compact">
              <thead>
                <tr><th>Shared game</th><th className="num">{nameA} playtime</th><th className="num">{nameB} playtime</th></tr>
              </thead>
              <tbody>
                {c.commonSorted.map((g) => {
                  const bg = B.games.find((x) => x.appid === g.appid);
                  return (
                    <tr key={g.appid}>
                      <td><div className="game-cell">{g.iconUrl && <img className="game-icon" src={g.iconUrl} alt="" />}{g.name}</div></td>
                      <td className="num">{g.playtimeHours > 0 ? `${g.playtimeHours} h` : "—"}</td>
                      <td className="num">{bg?.playtimeHours > 0 ? `${bg.playtimeHours} h` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        );
      })()}

      <h2 className="section-title">"If we add this account…" simulator</h2>
      <div className="toolbar">
        <select
          className="filter"
          value={candidateId || ""}
          onChange={(e) => setCandidateId(e.target.value || null)}
        >
          <option value="">— select candidate account —</option>
          {list.map((a) => (
            <option key={a.steamid} value={a.steamid}>
              {a.profile?.name || a.steamid}
            </option>
          ))}
        </select>
      </div>

      {candidate && added && (
        <>
          <div className="stat-grid">
            <StatCard
              label={`New games ${candidate.profile?.name} adds`}
              value={added.count}
              sub={`out of ${candidate.games.length} they own`}
              accent="var(--accent)"
            />
            <StatCard label="Added value" value={fmt(added.valueCents)} sub="new unique titles" accent="var(--good)" />
            <StatCard
              label="Family after adding"
              value={stats.uniqueGames + added.count}
              sub={`from ${stats.uniqueGames} unique now`}
            />
          </div>
          <h2 className="section-title">New titles this account brings ({added.count})</h2>
          <div className="game-grid">
            {added.games.slice(0, 60).map((g) => (
              <a key={g.appid} className="game-capsule" href={g.storeUrl} target="_blank" rel="noreferrer">
                <img
                  src={g.headerUrl}
                  alt=""
                  loading="lazy"
                  onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                />
                <span>{g.name}</span>
              </a>
            ))}
          </div>
          {added.games.length > 60 && (
            <p className="muted">…and {added.games.length - 60} more.</p>
          )}
        </>
      )}
    </div>
  );
}
