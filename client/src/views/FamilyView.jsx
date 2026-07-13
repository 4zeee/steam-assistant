import React, { useMemo, useState } from "react";
import StatCard from "../components/StatCard.jsx";
import PageTitle from "../components/PageTitle.jsx";
import Icon from "../components/Icon.jsx";
import { familyStats, newGamesIfAdded, compareAccounts, money } from "../lib/stats.js";

export default function FamilyView({ list, familyIds = [], onAddMember, onRemoveMember, currency = "USD" }) {
  const [candidateId, setCandidateId] = useState("");
  const [cmpA, setCmpA] = useState("");
  const [cmpB, setCmpB] = useState("");
  const [addSel, setAddSel] = useState("");
  const [minCopies, setMinCopies] = useState(1);
  const [libOpen, setLibOpen] = useState(false);
  const [libSort, setLibSort] = useState({ key: "priceCents", dir: "desc" });
  const [libQuery, setLibQuery] = useState("");
  const fmt = (cents) => money(cents, currency);

  const members = useMemo(() => list.filter((a) => familyIds.includes(a.steamid)), [list, familyIds]);
  const nonMembers = useMemo(() => list.filter((a) => !familyIds.includes(a.steamid)), [list, familyIds]);

  const fullStats = useMemo(() => (members.length ? familyStats(members) : null), [members]);

  const candidate = useMemo(() => (candidateId ? list.find((a) => a.steamid === candidateId) : null), [list, candidateId]);
  const added = useMemo(() => (candidate && fullStats ? newGamesIfAdded(candidate.games, fullStats.unionAppIds) : null), [candidate, fullStats]);

  // Co-op / multiplayer games across the family, with how many members own a copy.
  const { playTogether, threshold } = useMemo(() => {
    const mpByApp = new Map();
    for (const m of members) {
      for (const g of m.games) {
        if (!(g.coop || g.multiplayer)) continue;
        const e = mpByApp.get(g.appid) || { game: g, owners: 0 };
        e.owners += 1;
        mpByApp.set(g.appid, e);
      }
    }
    const thr = Math.min(minCopies, members.length);
    const list = [...mpByApp.values()]
      .filter((e) => e.owners >= thr)
      .sort((a, b) => b.owners - a.owners || (b.game.reviewPercent ?? 0) - (a.game.reviewPercent ?? 0));
    return { playTogether: list, threshold: thr };
  }, [members, minCopies]);

  const A = useMemo(() => members.find((m) => m.steamid === cmpA) || members[0], [members, cmpA]);
  const B = useMemo(() => members.find((m) => m.steamid === cmpB) || members[1], [members, cmpB]);

  const familyLib = useMemo(() => {
    if (!members.length) return [];
    const byApp = new Map();
    for (const m of members) {
      for (const g of m.games) {
        const e = byApp.get(g.appid);
        if (e) {
          e.copies += 1;
        } else {
          byApp.set(g.appid, { ...g, copies: 1 });
        }
      }
    }
    return [...byApp.values()];
  }, [members]);

  const filteredLib = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    const list = q ? familyLib.filter((g) => g.name.toLowerCase().includes(q)) : familyLib;
    const { key, dir } = libSort;
    const d = dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const av = a[key], bv = b[key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number") return (av - bv) * d;
      return String(av).localeCompare(String(bv)) * d;
    });
  }, [familyLib, libQuery, libSort]);

  const cycleLibSort = (key) => {
    setLibSort((prev) => prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "copies" ? "desc" : "asc" });
  };
  const libArrow = (key) => libSort.key === key ? (libSort.dir === "asc" ? " ↑" : " ↓") : "";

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
          {members.length === 0 && <span className="muted">No members yet.</span>}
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
          <p>Add members to see merged libraries and co-op games.</p>
          <p className="muted">
            {list.length === 0
              ? "Load accounts from the sidebar first."
              : "Pick accounts above and add them."}
          </p>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard label="Unique games in family" value={fullStats.uniqueGames} accent="var(--accent)" />
            <StatCard label="Shared titles" value={fullStats.sharedTitles} sub={`${fullStats.duplicateGames} duplicate copies`} />
            <StatCard label="Combined value" value={fmt(fullStats.combinedValueCents)} accent="var(--good)" />
            <StatCard label="Common value" value={fmt(fullStats.commonValueCents)} sub={`${fullStats.sharedTitles} titles owned by 2+`} />
            <StatCard label="Combined playtime" value={`${fullStats.combinedHours.toLocaleString()} h`} />
          </div>

          {members.length >= 2 && (
            <>
              <h2 className="section-title" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span>Play together: co-op / multiplayer ({playTogether.length})</span>
                <div className="copies-select">
                  <span>owned by at least</span>
                  <select value={minCopies} onChange={(e) => setMinCopies(Number(e.target.value))}>
                    {Array.from({ length: members.length }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n === members.length ? `all ${n}` : n}</option>
                    ))}
                  </select>
                  <span>{threshold === 1 ? "member" : "members"}</span>
                </div>
              </h2>
              {playTogether.length === 0 ? (
                <div className="empty-panel muted">No co-op or multiplayer games owned by at least {threshold} member{threshold !== 1 ? "s" : ""}.</div>
              ) : (
                <div className="game-grid">
                  {playTogether.slice(0, 30).map(({ game: g, owners }) => (
                    <a key={g.appid} className="game-capsule" href={g.storeUrl} target="_blank" rel="noreferrer">
                      <img src={g.headerUrl || ""} alt="" loading="lazy" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/logo.jpg"; }} />
                      <span className="copies-badge" title={`${owners} of ${members.length} members own a copy`}>{owners}×</span>
                      <span>{g.name}{g.coop ? " · co-op" : " · MP"}</span>
                    </a>
                  ))}
                </div>
              )}
            </>
          )}

          <h2 className="section-title">Contribution by member</h2>
          <div className="table-scroll">
          <table className="library compact">
            <thead>
              <tr><th>Member</th><th className="num">Owned</th><th className="num">Unique to them</th><th className="num">Unique value</th><th className="num">Share</th></tr>
            </thead>
            <tbody>
              {fullStats.perAccount.map((a) => (
                <tr key={a.steamid}>
                  <td><div className="game-cell">{a.avatar && <img className="game-icon" src={a.avatar} alt="" />}{a.name}</div></td>
                  <td className="num">{a.total}</td>
                  <td className="num">{a.unique}</td>
                  <td className="num">{fmt(a.uniqueValueCents)}</td>
                  <td className="num">{((a.unique / fullStats.uniqueGames) * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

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

          <h2 className="section-title">"If we add this account…" simulator</h2>
          {nonMembers.length > 0 ? (
            <>
              <div className="toolbar">
                <select className="filter" value={candidateId} onChange={(e) => setCandidateId(e.target.value)}>
                  <option value="">Pick a loaded account outside the family</option>
                  {nonMembers.map((a) => (
                    <option key={a.steamid} value={a.steamid}>{a.profile?.name || a.steamid}</option>
                  ))}
                </select>
              </div>
              {candidate && added && (
                <>
                  <div className="stat-grid">
                    <StatCard label={`New games ${candidate.profile?.name} adds`} value={added.count} sub={`of ${candidate.games.length} they own`} accent="var(--accent)" />
                    <StatCard label="Added value" value={fmt(added.valueCents)} sub="new unique titles" accent="var(--good)" />
                    <StatCard label="Family after adding" value={fullStats.uniqueGames + added.count} sub={`from ${fullStats.uniqueGames} unique now`} />
                  </div>
                  {added.games.length > 0 && (
                    <div className="game-grid" style={{ marginTop: 12 }}>
                      {added.games.map((g) => (
                        <a key={g.appid} className="game-capsule" href={g.storeUrl} target="_blank" rel="noreferrer">
                          <img src={g.headerUrl || ""} alt="" loading="lazy" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/logo.jpg"; }} />
                          <span>{g.name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <p className="muted" style={{ fontSize: 13 }}>Load other accounts and add them to the family to use the simulator.</p>
          )}

          <h2 className="section-title collapsible" onClick={() => setLibOpen((v) => !v)} style={{ cursor: "pointer" }}>
            <Icon name={libOpen ? "down" : "right"} size={16} />
            Family library ({familyLib.length} games)
          </h2>
          <div className="toolbar">
            <input
              className="filter"
              placeholder="Filter by name…"
              value={libQuery}
              onChange={(e) => setLibQuery(e.target.value)}
            />
            <span className="muted">{filteredLib.length} of {familyLib.length}</span>
          </div>
          <div className="table-scroll">
          <table className="library compact">
            <thead>
              <tr>
                <th>Game</th>
                <th className={`num sortable${libSort.key === "copies" ? " sorted" : ""}`} onClick={() => cycleLibSort("copies")}>Copies{libArrow("copies")}</th>
                <th className={`num sortable${libSort.key === "priceCents" ? " sorted" : ""}`} onClick={() => cycleLibSort("priceCents")}>Price{libArrow("priceCents")}</th>
              </tr>
            </thead>
            <tbody>
              {(libOpen ? filteredLib : filteredLib.slice(0, 10)).map((g) => (
                <tr key={g.appid}>
                  <td>
                    <div className="game-cell">
                      {g.iconUrl ? <img className="game-icon" src={g.iconUrl} alt="" loading="lazy" /> : <div className="game-icon placeholder" />}
                      <a href={g.storeUrl} target="_blank" rel="noreferrer" className="game-name">{g.name}</a>
                    </div>
                  </td>
                  <td className="num"><span className="copies-badge" style={{ position: "static" }}>{g.copies}×</span></td>
                  <td className="num">{g.priceFormatted || <span className="muted">–</span>}</td>
                </tr>
              ))}
              {filteredLib.length === 0 && <tr><td colSpan={3} className="muted">No games found.</td></tr>}
            </tbody>
          </table>
          </div>
          {filteredLib.length > 10 && !libOpen && (
            <button className="btn-ghost small" onClick={() => setLibOpen(true)} style={{ marginTop: 8 }}>
              Show all {filteredLib.length} games
            </button>
          )}
        </>
      )}
    </div>
  );
}
