import React from "react";
import Icon from "./Icon.jsx";
import { valueStats, genreStats, achievementStats, money } from "../lib/stats.js";

// A shareable summary card for an account. (Screenshot it to share.)
export default function YearInReview({ account, currency = "USD", onClose }) {
  if (!account) return null;
  const v = valueStats(account.games);
  const g = genreStats(account.games);
  const a = achievementStats(account.games);
  const topGenre = g.byPlaytime[0];
  const mostPlayed = v.mostPlayed?.[0];

  const Stat = ({ label, value }) => (
    <div className="yir-stat">
      <div className="yir-stat-value">{value}</div>
      <div className="yir-stat-label">{label}</div>
    </div>
  );

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div className="yir" onClick={(e) => e.stopPropagation()}>
        <button className="yir-close" onClick={onClose} title="Close"><Icon name="x" size={16} /></button>
        <div className="yir-head">
          {account.profile?.staticAvatar && <img className="yir-avatar" src={account.profile.staticAvatar} alt="" />}
          <div>
            <div className="yir-kicker">Library snapshot</div>
            <h2>{account.profile?.name || account.steamid}</h2>
          </div>
        </div>

        <div className="yir-grid">
          <Stat label="Games owned" value={v.totalGames} />
          <Stat label="Hours played" value={v.totalHours.toLocaleString()} />
          <Stat label="Library value" value={money(v.totalValueCents, currency)} />
          <Stat label="Games finished" value={a.perfectGames} />
          <Stat label="Avg completion" value={v.avgCompletion != null ? `${v.avgCompletion.toFixed(0)}%` : "—"} />
          <Stat label="Never opened" value={v.neverPlayedCount} />
        </div>

        <div className="yir-rows">
          {mostPlayed && (
            <div className="yir-row">
              <span className="yir-row-label">Most played</span>
              <span className="yir-row-value">{mostPlayed.name} · {mostPlayed.playtimeHours} h</span>
            </div>
          )}
          {topGenre && (
            <div className="yir-row">
              <span className="yir-row-label">Favourite genre</span>
              <span className="yir-row-value">{topGenre.genre} · {topGenre.hours.toLocaleString()} h</span>
            </div>
          )}
          <div className="yir-row">
            <span className="yir-row-label">Achievements earned</span>
            <span className="yir-row-value">{a.totalEarned.toLocaleString()}</span>
          </div>
        </div>

        <div className="yir-foot">Steam Assistant · screenshot to share</div>
      </div>
    </div>
  );
}
