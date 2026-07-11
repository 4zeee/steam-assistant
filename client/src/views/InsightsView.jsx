import React, { useMemo, useState } from "react";
import PageTitle from "../components/PageTitle.jsx";
import BarList from "../components/BarList.jsx";
import StatCard from "../components/StatCard.jsx";
import Icon from "../components/Icon.jsx";
import YearInReview from "../components/YearInReview.jsx";
import { fetchRarest } from "../api.js";
import { useBacklog } from "../state/useBacklog.js";
import { genreStats, completionBuckets, recommendations, achievementStats } from "../lib/stats.js";

export default function InsightsView({ account, currency = "USD" }) {
  const [pick, setPick] = useState(0);
  const [yir, setYir] = useState(false);
  const [rarest, setRarest] = useState(null);
  const [rarestLoading, setRarestLoading] = useState(false);
  const [rarestErr, setRarestErr] = useState(null);
  const { backlog, patch } = useBacklog(account?.steamid);

  async function loadRarest() {
    setRarestLoading(true);
    setRarestErr(null);
    try {
      setRarest(await fetchRarest(account.steamid));
    } catch (e) {
      setRarestErr(e.message);
    } finally {
      setRarestLoading(false);
    }
  }
  const stats = useMemo(() => {
    if (!account) return null;
    return {
      genres: genreStats(account.games),
      buckets: completionBuckets(account.games),
      recs: recommendations(account.games),
      ach: achievementStats(account.games),
      recent: account.games
        .filter((g) => (g.playtime2weeks || 0) > 0)
        .sort((a, b) => b.playtime2weeks - a.playtime2weeks)
        .slice(0, 8),
    };
  }, [account?.games]);

  if (!account || !stats) return null;
  const { genres, buckets, recs, ach, recent } = stats;
  const gem = recs.gems.length ? recs.gems[pick % recs.gems.length] : null;
  const fmtHrs = (min) => (min >= 60 ? `${(min / 60).toFixed(1)} h` : `${min} min`);

  return (
    <div className="view">
      <div className="view-head">
        <PageTitle icon="compass" title={`Insights: ${account.profile?.name}`} />
        <button className="ghost-btn" onClick={() => setYir(true)}>
          <Icon name="star" size={14} /> Year in review
        </button>
      </div>
      {yir && <YearInReview account={account} currency={currency} onClose={() => setYir(false)} />}

      {/* What to play next */}
      <h2 className="section-title">What to play next</h2>
      <div className="wtp">
        {gem ? (
          <div className="wtp-hero">
            <a href={gem.storeUrl} target="_blank" rel="noreferrer">
              <img src={gem.headerUrl} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
            </a>
            <div className="wtp-body">
              <div className="wtp-tag">Unplayed · highly rated</div>
              <h3>{gem.name}</h3>
              <div className="wtp-meta">
                {gem.reviewPercent != null && (
                  <span className={`reviewscore ${gem.reviewPercent >= 75 ? "good" : gem.reviewPercent >= 50 ? "ok" : "bad"}`} title={`Steam reviews${gem.reviewLabel ? ` · ${gem.reviewLabel}` : ""}`}>{gem.reviewPercent}%</span>
                )}
                {gem.publisher && <span className="muted">{gem.publisher}</span>}
                {gem.priceFormatted && <span className="muted">· {gem.priceFormatted}</span>}
              </div>
              <div className="wtp-actions">
                <button className="ghost-btn" onClick={() => patch(gem.appid, { status: backlog[gem.appid]?.status === "backlog" ? "" : "backlog" })}>
                  <Icon name="bookmark" size={14} /> {backlog[gem.appid]?.status === "backlog" ? "In backlog" : "Add to backlog"}
                </button>
                <button className="ghost-btn" onClick={() => setPick((p) => p + 1)}>
                  <Icon name="compass" size={14} /> Another suggestion
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="empty-panel">No unplayed rated games. You've started everything worth playing!</div>
        )}

        {recs.almostThere.length > 0 && (
          <div className="wtp-side">
            <div className="side-label">Almost finished (≥60%)</div>
            {recs.almostThere.map((g) => (
              <a key={g.appid} className="mini-row" href={g.storeUrl} target="_blank" rel="noreferrer">
                <span className="mini-name">{g.name}</span>
                <span className="mini-val">{g.completion}%</span>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Recently played */}
      {recent.length > 0 && (
        <>
          <h2 className="section-title">Recently played (last 2 weeks)</h2>
          <div className="game-grid">
            {recent.map((g) => (
              <a key={g.appid} className="game-capsule" href={g.storeUrl} target="_blank" rel="noreferrer">
                <img src={g.headerUrl} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                <span>{g.name} · {fmtHrs(g.playtime2weeks)}</span>
              </a>
            ))}
          </div>
        </>
      )}

      {/* Analytics */}
      <h2 className="section-title">Library by genre</h2>
      <div className="two-col">
        <div className="panel">
          <div className="panel-head">Most-owned genres</div>
          <BarList rows={genres.byCount.map((g) => ({ label: g.genre, value: g.count }))} format={(v) => `${v}`} />
        </div>
        <div className="panel">
          <div className="panel-head">Most-played genres (hours)</div>
          <BarList rows={genres.byPlaytime.map((g) => ({ label: g.genre, value: g.hours }))} format={(v) => `${v.toLocaleString()} h`} accent="var(--teal)" />
        </div>
      </div>

      <h2 className="section-title">Completion distribution</h2>
      <div className="panel">
        <BarList rows={buckets.map((b) => ({ label: b.label, value: b.count }))} format={(v) => `${v}`} accent="var(--good)" />
      </div>

      {/* Achievements */}
      <h2 className="section-title">Achievements</h2>
      <div className="stat-grid">
        <StatCard label="Perfect games (100%)" value={ach.perfectGames} sub={`of ${ach.gamesWithAchievements} with achievements`} accent="var(--good)" />
        <StatCard label="Achievements earned" value={ach.totalEarned.toLocaleString()} sub={`of ${ach.totalPossible.toLocaleString()} possible`} />
        <StatCard label="Overall completion" value={ach.overall != null ? `${ach.overall}%` : "–"} sub="across all achievement games" accent="var(--accent)" />
      </div>
      <h2 className="section-title">Closest to 100%</h2>
      <div className="panel">
        {ach.closest.map((g) => (
          <div className="mini-row" key={g.appid}>
            <span className="mini-name">{g.name}</span>
            <div className="completion">
              <div className="bar"><div className="bar-fill" style={{ width: `${g.completion}%` }} /></div>
              <span>{g.completion}%</span>
            </div>
            <span className="mini-val muted">{g.achievementsAchieved}/{g.achievementsTotal}</span>
          </div>
        ))}
        {ach.closest.length === 0 && <div className="muted">No in-progress achievement games.</div>}
      </div>

      <h2 className="section-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span>Rarest achievements you've earned</span>
        {rarest == null && (
          <button className="ghost-btn" onClick={loadRarest} disabled={rarestLoading} style={{ textTransform: "none", letterSpacing: 0 }}>
            {rarestLoading ? "Scanning…" : "Show"}
          </button>
        )}
      </h2>
      {rarestErr && <div className="empty-panel">{rarestErr}</div>}
      {rarest == null && !rarestLoading && !rarestErr && (
        <div className="empty-panel muted">By global unlock rate. Click “Show” to scan your played games (first scan takes a few seconds).</div>
      )}
      {rarestLoading && <div className="empty-panel">Scanning your games for their rarest unlocks…</div>}
      {rarest && rarest.length > 0 && (
        <div className="rarest-grid">
          {rarest.map((r, i) => (
            <div className="rarest-card" key={`${r.appid}-${i}`}>
              {r.icon ? <img src={r.icon} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : <div className="rarest-noimg" />}
              <div className="rarest-info">
                <div className="rarest-name" title={r.name}>{r.name}</div>
                <div className="rarest-game" title={r.game}>{r.game}</div>
              </div>
              <div className="rarest-pct">{r.percent < 1 ? r.percent.toFixed(1) : Math.round(r.percent)}%</div>
            </div>
          ))}
        </div>
      )}
      {rarest && rarest.length === 0 && <div className="empty-panel muted">No global-rate data found for your unlocked achievements.</div>}
    </div>
  );
}
