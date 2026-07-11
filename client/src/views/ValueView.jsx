import React, { useMemo } from "react";
import StatCard from "../components/StatCard.jsx";
import PageTitle from "../components/PageTitle.jsx";
import Icon from "../components/Icon.jsx";
import { valueStats, money, hours } from "../lib/stats.js";

export default function ValueView({ account, currency = "USD" }) {
  const s = useMemo(() => (account ? valueStats(account.games) : null), [account?.games]);
  if (!account || !s) return null;

  const fmt = (cents) => money(cents, currency);
  const rate = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  const cph = s.costPerHour != null ? rate(s.costPerHour) : "–";

  return (
    <div className="view">
      <PageTitle icon="wallet" title={`Account Value: ${account.profile?.name}`} />

      <div className="stat-grid">
        <StatCard
          label="Total library value"
          value={fmt(s.totalValueCents)}
          sub={`${s.pricedCount} priced · ${s.freeCount} free`}
          hint="Sum of the current store price of every owned game that has one."
          accent="var(--accent)"
        />
        <StatCard
          label="Value at all-time lows"
          value={fmt(s.totalLowValueCents)}
          sub={`if every game were bought at its record-low price (${s.lowPricedCount} games)`}
          hint="Sum of each game's lowest price ever recorded on IsThereAnyDeal, in your region."
          accent="var(--teal)"
        />
        <StatCard
          label="Potential savings"
          value={fmt(s.savingsCents)}
          sub="current value − all-time-low value"
          hint="How much less the library would have cost if each game were bought at its all-time low."
          accent="var(--good)"
        />
        <StatCard label="Total time played" value={`${s.totalHours.toLocaleString()} h`} sub={`${s.playedCount} of ${s.totalGames} games opened`} />
        <StatCard
          label="Average cost per hour"
          value={cph}
          sub="total value ÷ total hours. Lower is better."
          hint="Library value divided by total hours played."
          accent="var(--good)"
        />
        <StatCard
          label="Games never opened"
          value={s.neverPlayedCount}
          sub={`about ${fmt(s.unplayedValueCents)} not yet used`}
          accent="var(--bad)"
        />
      </div>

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
