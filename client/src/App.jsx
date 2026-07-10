import React, { useEffect, useState } from "react";
import { useAccounts } from "./state/useAccounts.js";
import { useWatchlist } from "./state/useWatchlist.js";
import { useWatchlistPrices } from "./state/useWatchlistPrices.js";
import Sidebar from "./components/Sidebar.jsx";
import Icon from "./components/Icon.jsx";
import LibraryView from "./views/LibraryView.jsx";
import ValueView from "./views/ValueView.jsx";
import InsightsView from "./views/InsightsView.jsx";
import PricesView from "./views/PricesView.jsx";
import FamilyView from "./views/FamilyView.jsx";
import BacklogView from "./views/BacklogView.jsx";

const LS_VIEW = "steamAssistant.view";

export default function App() {
  const acc = useAccounts();
  const [view, setView] = useState(() => localStorage.getItem(LS_VIEW) || "library");
  const watch = useWatchlist();
  const country = acc.region.cc.toUpperCase();
  const wl = useWatchlistPrices(watch.items, country);

  const hasAccounts = acc.list.length > 0;
  const currency = acc.region.currency;

  useEffect(() => {
    localStorage.setItem(LS_VIEW, view);
  }, [view]);

  return (
    <div className="layout">
      <Sidebar
        view={view}
        onView={setView}
        list={acc.list}
        activeId={acc.activeId}
        onActive={acc.setActiveId}
        onAdd={acc.addAccount}
        onRemove={acc.removeAccount}
        onRefresh={acc.refreshActive}
        refreshing={acc.active ? Boolean(acc.loading[acc.activeId]) : false}
        loading={acc.loading}
        progress={acc.progress}
        errors={acc.errors}
        region={acc.region}
        onRegion={acc.changeRegion}
        watchAlerts={wl.alertCount}
      />

      <main className="main">
        {!hasAccounts ? (
          <Welcome loading={acc.anyLoading} progress={acc.progress} />
        ) : view === "library" ? (
          <LibraryView account={acc.active} />
        ) : view === "value" ? (
          <ValueView account={acc.active} currency={currency} />
        ) : view === "insights" ? (
          <InsightsView account={acc.active} />
        ) : view === "prices" ? (
          <PricesView
            country={country}
            currency={currency}
            library={acc.active?.games || []}
            steamid={acc.active?.steamid}
            watch={watch}
            watchPrices={wl.prices}
          />
        ) : view === "family" ? (
          <FamilyView list={acc.list} currency={currency} />
        ) : view === "backlog" ? (
          <BacklogView account={acc.active} />
        ) : null}

        {hasAccounts && !acc.active && (view === "library" || view === "value" || view === "insights" || view === "backlog") && (
          <div className="empty-panel">
            <p>Select an account from the sidebar to see this view.</p>
          </div>
        )}
      </main>
    </div>
  );
}

function Welcome({ loading, progress }) {
  const active = Object.values(progress || {})[0];
  return (
    <div className="welcome">
      <div className="welcome-card">
        <span className="welcome-logo">
          <Icon name="gamepad" size={30} />
        </span>
        <h1>Steam Assistant</h1>
        <p>
          A companion for your Steam library — sort and value your games, track
          prices, merge family libraries, and manage your backlog.
        </p>
        {loading ? (
          <div className="welcome-loading">
            <p className="muted">Loading your library…</p>
            {active && (
              <>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.round((active.done / active.total) * 100)}%` }} />
                </div>
                <p className="muted small">{active.done} / {active.total} games enriched</p>
              </>
            )}
          </div>
        ) : (
          <>
            <p className="muted">
              Add an account in the sidebar to begin — a SteamID64, a vanity name, or a full profile URL.
            </p>
            <p className="muted small">
              The target profile's <strong>game details</strong> must be set to Public in Steam privacy settings.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
