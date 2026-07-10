import React, { useState } from "react";
import StatCard from "../components/StatCard.jsx";
import PageTitle from "../components/PageTitle.jsx";
import Icon from "../components/Icon.jsx";
import { familyStats, newGamesIfAdded, compareAccounts, money } from "../lib/stats.js";

export default function FamilyView({ list, familyIds = [], onAddMember, onRemoveMember, currency = "USD" }) {
  const [candidateId, setCandidateId] = useState("");
  const [cmpA, setCmpA] = useState("");
  const [cmpB, setCmpB] = useState("");
  const [addSel, setAddSel] = useState("");
  const fmt = (cents) => money(cents, currency);

  const members = list.filter((a) => familyIds.includes(a.steamid));
  const nonMembers = list.filter((a) => !familyIds.includes(a.steamid));

  const fullStats = members.length ? familyStats(members) : null;

  const candidate = candidateId ? list.find((a) => a.steamid === candidateId) : null;
  const added = candidate && fullStats ? newGamesIfAdded(candidate.games, fullStats.unionAppIds) : null;

  // Co-op / multiplayer games every family member owns.
  let playTogether = [];
  if (members.length >= 2) {
    const ownedByAll = members.map((a) => new Set(a.games.map((g) => g.appid)));
    playTogether = members[0].games
      .filter((g) => (g.coop || g.multiplayer) && ownedByAll.every((s) => s.has(g.appid)))
      .sort((a, b) => (b.reviewPercent ?? 0) - (a.reviewPercent ?? 0));
  }

  const A = members.find((m) => m.steamid === cmpA) || members[0];
  const B = members.find((m) => m.steamid === cmpB) || members[1];

  return (
    <div className="view">
      <PageTitle icon="users" title="Family Sharing" />

      {/* Manage members */}
      <div className="family-manage">
        <div className="side-label">Your family ({members.length})</div>
        <div className="family-members">
          {members.map((m) => (
            <div className="family-chip" key={m.steamid}>
              {m.profile?.staticAvatar && <img src={m.profile.staticAvatar} alt="" />}
              <span>{m.profile?.name || m.steamid}</span>
              <button onClick={() => onRemoveMember(m.steamid)} title="Remove from family"><Icon name="x" size={13} /></button>
            </div>
          ))}
          {members.length === 0 && <span className="muted">No members yet — add loaded accounts to build a family.</span>}
        </div>
        {nonMembers.length > 0 && (
          <div className="toolbar" style={{ margin: "10px 0 0" }}>
            <select className="filter" value={addSel} onChange={(e) => setAddSel(e.target.value)}>
              <option value="">Select an account…</option>
              {nonMembers.map((a) => (
                <option key={a.steamid} value={a.steamid}>{a.profile?.name || a.steamid}</option>
              ))}
            </select>
            <button
              onClick={() => { if (addSel) { onAddMember(addSel); setAddSel(""); } }}
              disabled={!addSel}
            >
              <Icon name="plus" size={14} /> Add member
            </button>
          </div>
        )}
      </div>

      {members.length === 0 ? (
        <div className="empty-panel" style={{ marginTop: 20 }}>
          <p>Build your family to see merged libraries, what you can play together, and more.</p>
          <p className="muted">
            {list.length === 0
              ? "Load some accounts from the sidebar first."
              : "Pick accounts above and add them as members."}
          </p>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard label="Unique games in family" value={fullStats.uniqueGames} sub="playable across the family" accent="var(--accent)" />
            <StatCard label="Shared / duplicate titles" value={fullStats.sharedTitles} sub={`${fullStats.duplicateGames} redundant copies`} />
            <StatCard label="Combined value" value={fmt(fullStats.combinedValueCents)} sub="unique titles, current prices" accent="var(--good)" />
            <StatCard label="Combined playtime" value={`${fullStats.combinedHours.toLocaleString()} h`} sub="all members" />
          </div>

          {members.length >= 2 && (
            <>
              <h2 className="section-title">Play together — co-op / multiplayer everyone owns ({playTogether.length})</h2>
              {playTogether.length === 0 ? (
                <div className="empty-panel muted">No co-op or multiplayer games owned by all {members.length} members.</div>
              ) : (
                <div className="game-grid">
                  {playTogether.slice(0, 30).map((g) => (
                    <a key={g.appid} className="game-capsule" href={g.storeUrl} target="_blank" rel="noreferrer">
                      <img src={g.headerUrl} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                      <span>{g.name}{g.coop ? " · co-op" : " · MP"}</span>
                    </a>
                  ))}
                </div>
              )}
            </>
          )}

          <h2 className="section-title">Contribution by member</h2>
          <table className="library compact">
            <thead>
              <tr><th>Member</th><th className="num">Owned</th><th className="num">Unique to them</th><th className="num">Share</th></tr>
            </thead>
            <tbody>
              {fullStats.perAccount.map((a) => (
                <tr key={a.steamid}>
                  <td><div className="game-cell">{a.avatar && <img className="game-icon" src={a.avatar} alt="" />}{a.name}</div></td>
                  <td className="num">{a.total}</td>
                  <td className="num">{a.unique}</td>
                  <td className="num">{((a.unique / fullStats.uniqueGames) * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>

          {members.length >= 2 && A && B && (
            <>
              <h2 className="section-title">Compare two members</h2>
              <div className="toolbar">
                <select className="filter" value={A.steamid} onChange={(e) => setCmpA(e.target.value)}>
                  {members.map((m) => <option key={m.steamid} value={m.steamid}>{m.profile?.name || m.steamid}</option>)}
                </select>
                <span className="muted">vs</span>
                <select className="filter" value={B.steamid} onChange={(e) => setCmpB(e.target.value)}>
                  {members.map((m) => <option key={m.steamid} value={m.steamid}>{m.profile?.name || m.steamid}</option>)}
                </select>
              </div>
              {A.steamid !== B.steamid && (() => {
                const c = compareAccounts(A, B);
                const nameA = A.profile?.name || "A", nameB = B.profile?.name || "B";
                return (
                  <div className="stat-grid">
                    <StatCard label="Games in common" value={c.commonCount} sub="owned by both" accent="var(--accent)" />
                    <StatCard label={`Only ${nameA}`} value={c.aOnly.length} sub={`${fmt(c.aValueCents)} · ${c.aHours.toLocaleString()} h`} />
                    <StatCard label={`Only ${nameB}`} value={c.bOnly.length} sub={`${fmt(c.bValueCents)} · ${c.bHours.toLocaleString()} h`} />
                  </div>
                );
              })()}
            </>
          )}

          {nonMembers.length > 0 && (
            <>
              <h2 className="section-title">"If we add this account…" simulator</h2>
              <div className="toolbar">
                <select className="filter" value={candidateId} onChange={(e) => setCandidateId(e.target.value)}>
                  <option value="">— pick a loaded account outside the family —</option>
                  {nonMembers.map((a) => (
                    <option key={a.steamid} value={a.steamid}>{a.profile?.name || a.steamid}</option>
                  ))}
                </select>
              </div>
              {candidate && added && (
                <div className="stat-grid">
                  <StatCard label={`New games ${candidate.profile?.name} adds`} value={added.count} sub={`of ${candidate.games.length} they own`} accent="var(--accent)" />
                  <StatCard label="Added value" value={fmt(added.valueCents)} sub="new unique titles" accent="var(--good)" />
                  <StatCard label="Family after adding" value={fullStats.uniqueGames + added.count} sub={`from ${fullStats.uniqueGames} unique now`} />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
