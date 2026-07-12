import React, { useEffect, useMemo, useRef, useState } from "react";
import PageTitle from "../components/PageTitle.jsx";
import Icon from "../components/Icon.jsx";
import StatCard from "../components/StatCard.jsx";
import PriceChart from "../components/PriceChart.jsx";
import { priceConfig, searchPrices, fetchPrice } from "../api.js";

const money = (cents, currency = "USD") =>
  cents == null ? "–" : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

// "Should I buy now?" verdict from current price vs all-time low.
function dealVerdict(cur, atl) {
  if (cur == null || atl == null) return null;
  if (cur <= atl) return { label: "Great buy. At its all-time low.", cls: "good" };
  const pct = ((cur - atl) / atl) * 100;
  if (pct <= 15) return { label: `Good buy. ${Math.round(pct)}% above its low.`, cls: "good" };
  if (pct <= 40) return { label: `Okay. ${Math.round(pct)}% above its low.`, cls: "ok" };
  return { label: `Wait. ${Math.round(pct)}% above its low.`, cls: "bad" };
}

export default function PricesView({ country = "US", currency = "USD", library = [], steamid, watch, watchPrices = {}, target, alertsEnabled, onToggleAlerts }) {
  const [configured, setConfigured] = useState(true);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState(null);
  const searchTimer = useRef(null);

  useEffect(() => {
    priceConfig().then((c) => setConfigured(c.configured)).catch(() => {});
  }, []);

  // Debounced search.
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      try {
        setResults(await searchPrices(query.trim()));
        setOpen(true);
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(searchTimer.current);
  }, [query]);

  async function loadGame(g) {
    setOpen(false);
    setQuery("");
    setResults([]);
    setLoading(true);
    setError(null);
    try {
      const r = await fetchPrice({ id: g.id, appid: g.appid, title: g.title, country });
      setReport(r);
    } catch (err) {
      setError(err.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  async function importWishlist() {
    if (!steamid) return;
    setImporting(true);
    setImportMsg(null);
    try {
      const { count } = await watch.syncWishlist();
      setImportMsg(count ? `Synced ${count} wishlist games.` : "Wishlist is empty or private.");
    } catch (err) {
      setImportMsg(err.message);
    } finally {
      setImporting(false);
    }
  }

  // Reload the open report when region changes.
  useEffect(() => {
    if (report?.game) {
      loadGame({ id: report.game.id, appid: report.game.appid, title: report.game.title });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country]);

  // Load a game requested from elsewhere (e.g. the ⌘K command palette).
  useEffect(() => {
    if (target && (target.appid || target.id)) loadGame(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const cur = report?.current;
  const repCurrency = cur?.price?.currency || currency;
  const atNow = cur?.price?.cents;
  const atl = report?.lows?.all?.cents;
  const atAllTimeLow = atNow != null && atl != null && atNow <= atl;

  const libraryPicks = useMemo(
    () => library.filter((g) => g.priceCents != null).slice(0, 8),
    [library],
  );

  if (!configured) {
    return (
      <div className="view">
        <PageTitle icon="chart" title="Price Tracker" />
        <div className="empty-panel">
          <p>The IsThereAnyDeal API key isn't configured on the server.</p>
          <p className="muted">
            Add <code>ITAD_API_KEY</code> to <code>server/.env</code> and restart the server.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="view">
      <PageTitle icon="chart" title="Price Tracker" />

      {/* Search */}
      <div className="price-search">
        <Icon name="search" size={18} className="price-search-icon" />
        <input
          placeholder="Search for a game…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
        />
        {open && results.length > 0 && (
          <div className="search-dropdown" onMouseLeave={() => setOpen(false)}>
            {results.map((r) => (
              <button key={r.id} className="search-result" onClick={() => loadGame(r)}>
                {r.boxart ? <img src={r.boxart} alt="" /> : <div className="sr-noimg" />}
                <span>{r.title}</span>
                <span className="sr-type">{r.type}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick picks from library */}
      {!report && libraryPicks.length > 0 && (
        <>
          <div className="side-label" style={{ marginTop: 18 }}>From your library</div>
          <div className="quick-picks">
            {libraryPicks.map((g) => (
              <button key={g.appid} className="quick-pick" onClick={() => loadGame({ appid: g.appid })}>
                <img src={g.headerUrl} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                <span>{g.name}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {error && <div className="empty-panel" style={{ marginTop: 16 }}>{error}</div>}
      {loading && <div className="empty-panel" style={{ marginTop: 16 }}>Loading price data…</div>}

      {/* Report */}
      {report && !loading && (
        <div className="price-report">
          <div className="pr-header">
            {report.game.boxart && <img className="pr-box" src={report.game.boxart} alt="" />}
            <div className="pr-head-main">
              <h2>{report.game.title}</h2>
              {cur ? (
                <div className="pr-price-row">
                  <span className="pr-price">{money(cur.price.cents, repCurrency)}</span>
                  {cur.cut > 0 && <span className="pr-cut">−{cur.cut}%</span>}
                  {cur.regular && cur.cut > 0 && (
                    <span className="pr-regular">{money(cur.regular.cents, repCurrency)}</span>
                  )}
                  <span className="pr-shop">at {cur.shop}</span>
                  {report.msrp?.cents != null && (
                    <span className="pr-msrp">MSRP {money(report.msrp.cents, repCurrency)}</span>
                  )}
                  {cur.url && (
                    <a className="pr-buy" href={cur.url} target="_blank" rel="noreferrer">
                      Open deal <Icon name="external" size={13} />
                    </a>
                  )}
                </div>
              ) : (
                <div className="muted">No current deals found.</div>
              )}
              {(() => {
                const v = dealVerdict(atNow, atl);
                return v ? <div className={`deal-verdict ${v.cls}`}>{v.label}</div> : null;
              })()}
            </div>
            <WatchButton watch={watch} game={report.game} />
          </div>

          <div className="stat-grid" style={{ marginTop: 4 }}>
            <StatCard label="MSRP" value={money(report.msrp?.cents, repCurrency)} sub="regular list price" />
            <StatCard label="All-time low" value={money(atl, repCurrency)} sub="lowest price ever recorded" accent="var(--good)" />
            <StatCard label="Low (past year)" value={money(report.lows?.y1?.cents, repCurrency)} />
            <StatCard label="Low (past 3 months)" value={money(report.lows?.m3?.cents, repCurrency)} />
            <StatCard
              label="Current vs all-time low"
              value={atNow != null && atl != null ? (atNow <= atl ? "Best ever" : `+${money(atNow - atl, repCurrency)}`) : "–"}
              sub={atNow != null && atl != null && atNow > atl ? "above the all-time low" : "you won't beat this"}
              accent={atAllTimeLow ? "var(--good)" : undefined}
            />
          </div>

          <h2 className="section-title">Price history {report.historySource === "lowest" && "(lowest across stores)"}</h2>
          <PriceChart history={report.history} currency={repCurrency} />

          <h2 className="section-title">Current prices across stores</h2>
          <div className="table-scroll">
          <table className="library compact">
            <thead>
              <tr>
                <th>Store</th>
                <th className="num">Price</th>
                <th className="num">Discount</th>
                <th className="num">Store low</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {report.deals.map((d, i) => (
                <tr key={i}>
                  <td>{d.shop}</td>
                  <td className="num">{money(d.price?.cents, repCurrency)}</td>
                  <td className="num">{d.cut > 0 ? `−${d.cut}%` : "–"}</td>
                  <td className="num">{money(d.storeLow?.cents, repCurrency)}</td>
                  <td className="num">
                    {d.url && <a href={d.url} target="_blank" rel="noreferrer">visit ↗</a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Watchlist */}
      <Watchlist
        watch={watch}
        rows={watchPrices}
        currency={currency}
        onOpen={loadGame}
        onImport={importWishlist}
        importing={importing}
        importMsg={importMsg}
        canImport={Boolean(steamid)}
        alertsEnabled={alertsEnabled}
        onToggleAlerts={onToggleAlerts}
      />
    </div>
  );
}

function WatchButton({ watch, game }) {
  const watched = watch.has(game);
  return (
    <button
      className={`watch-btn ${watched ? "on" : ""}`}
      onClick={() => (watched ? watch.remove(String(game.id || game.appid)) : watch.add(game))}
    >
      <Icon name="bookmark" size={15} />
      {watched ? "Watching" : "Watch price"}
    </button>
  );
}

function Watchlist({ watch, rows, currency, onOpen, onImport, importing, importMsg, canImport, alertsEnabled, onToggleAlerts }) {
  // Wishlist totals + games currently discounted below MSRP.
  const summary = useMemo(() => {
    const acc = watch.items.reduce(
      (acc, it) => {
        const r = rows[it.key];
        if (!r) return acc;
        if (r.currentCents != null) acc.now += r.currentCents;
        if (r.lowCents != null) acc.low += r.lowCents;
        const msrp = r.msrpCents ?? it.msrpCents;
        if (r.currentCents != null && msrp != null && r.currentCents < msrp) {
          acc.deals.push({ it, cur: r.currentCents, msrp, cc: r.currency || currency, cut: Math.round(((msrp - r.currentCents) / msrp) * 100) });
        }
        return acc;
      },
      { now: 0, low: 0, deals: [] },
    );
    acc.deals.sort((a, b) => b.cut - a.cut);
    return acc;
  }, [watch.items, rows, currency]);

  return (
    <>
      <h2 className="section-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <Icon name="bookmark" size={14} /> Watchlist
        </span>
        {canImport && (
          <button className="ghost-btn" onClick={onImport} disabled={importing} style={{ textTransform: "none", letterSpacing: 0 }}>
            <Icon name="download" size={13} /> {importing ? "Syncing…" : "Sync wishlist"}
          </button>
        )}
        <button className={`ghost-btn ${alertsEnabled ? "on" : ""}`} onClick={onToggleAlerts} style={{ textTransform: "none", letterSpacing: 0 }}>
          <Icon name="bell" size={13} /> {alertsEnabled ? "Alerts on" : "Alerts off"}
        </button>
        {importMsg && <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>{importMsg}</span>}
      </h2>

      {watch.items.length > 0 && (
        <>
          <div className="stat-grid" style={{ marginBottom: 14 }}>
            <StatCard label="Wishlist cost now" value={money(summary.now, currency)} sub={`${watch.items.length} games tracked`} accent="var(--accent)" />
            <StatCard label="At all-time lows" value={money(summary.low, currency)} sub="if each hit its record low" accent="var(--teal)" />
            <StatCard label="On sale right now" value={summary.deals.length} sub={summary.deals.length ? `save ${money(summary.deals.reduce((s, d) => s + (d.msrp - d.cur), 0), currency)} vs MSRP` : "no active discounts"} accent="var(--good)" />
          </div>
          {summary.deals.length > 0 && (
            <div className="deal-feed">
              {summary.deals.slice(0, 8).map((d) => (
                <button key={d.it.key} className="deal-chip" onClick={() => onOpen({ id: d.it.id, appid: d.it.appid, title: d.it.title })}>
                  <span className="deal-cut">−{d.cut}%</span>
                  <span className="deal-name">{d.it.title || `App ${d.it.appid}`}</span>
                  <span className="deal-price">{money(d.cur, d.cc)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {watch.items.length === 0 ? (
        <div className="empty-panel">
          Nothing on this profile's watchlist yet. Search a game and hit <strong>Watch price</strong>
          {canImport && <>, or sync the Steam wishlist</>}.
        </div>
      ) : (
      <div className="table-scroll">
      <table className="library compact">
        <thead>
          <tr>
            <th>Game</th>
            <th className="num">Current</th>
            <th className="num">MSRP</th>
            <th className="num">All-time low</th>
            <th className="num">Target</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {[...watch.items]
            .sort((a, b) => {
              const ra = rows[a.key], rb = rows[b.key];
              const curA = ra?.currentCents, curB = rb?.currentCents;
              const atlA = ra?.lowCents, atlB = rb?.lowCents;
              const msrpA = ra?.msrpCents ?? a.msrpCents, msrpB = rb?.msrpCents ?? b.msrpCents;
              const aIsAtl = curA != null && atlA != null && curA <= atlA;
              const bIsAtl = curB != null && atlB != null && curB <= atlB;
              const aOnSale = curA != null && msrpA != null && curA < msrpA && !aIsAtl;
              const bOnSale = curB != null && msrpB != null && curB < msrpB && !bIsAtl;
              const priority = (isAtl, onSale) => isAtl ? 0 : onSale ? 1 : 2;
              return priority(aIsAtl, aOnSale) - priority(bIsAtl, bOnSale);
            })
            .map((it) => {
            const r = rows[it.key];
            const cc = r?.currency || currency;
            const cur = r?.currentCents ?? null;
            const msrp = r?.msrpCents ?? it.msrpCents ?? null;
            const atl = r?.lowCents ?? null;
            const targetCents = it.target != null ? Math.round(it.target * 100) : null;
            const isAtl = cur != null && atl != null && cur <= atl;
            const onSale = cur != null && msrp != null && cur < msrp && !isAtl;
            let status = "not tracked";
            let cls = "muted";
            if (cur != null) {
              if (isAtl) { status = "At all-time low"; cls = "good"; }
              else if (targetCents != null && cur <= targetCents) { status = "Below target"; cls = "good"; }
              else if (targetCents != null) { status = `${money(cur - targetCents, cc)} above target`; cls = ""; }
              else status = "Tracking";
            } else if (msrp != null) {
              status = "not on ITAD";
            }
            return (
              <tr key={it.key} className={isAtl ? "row-atl" : onSale ? "row-sale" : ""}>
                <td>
                  <button className="linkish" onClick={() => onOpen({ id: it.id, appid: it.appid, title: it.title })}>
                    {it.title || r?.game?.title || `App ${it.appid || it.key}`}
                  </button>
                </td>
                <td className="num">{money(cur, cc)}</td>
                <td className="num">{money(msrp, cc)}</td>
                <td className="num">{money(atl, cc)}</td>
                <td className="num">
                  <input
                    className="target-input"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="set"
                    value={it.target ?? ""}
                    onChange={(e) => watch.setTarget(it.key, e.target.value === "" ? null : Number(e.target.value))}
                  />
                </td>
                <td><span className={`watch-status ${cls}`}>{status}</span></td>
                <td className="num">
                  <button className="chip-remove" onClick={() => watch.remove(it.key)} title="Remove"><Icon name="x" size={14} /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      )}
    </>
  );
}
