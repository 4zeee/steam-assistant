import React, { useEffect, useRef, useState } from "react";
import { useAccounts } from "./state/useAccounts.js";
import { useWatchlist } from "./state/useWatchlist.js";
import { useWatchlistPrices } from "./state/useWatchlistPrices.js";
import { useTheme } from "./state/useTheme.js";
import { useNotifications } from "./state/useNotifications.js";
import Sidebar from "./components/Sidebar.jsx";
import Icon from "./components/Icon.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import TopBar from "./components/TopBar.jsx";
import Modal from "./components/Modal.jsx";
import FeedbackForm from "./components/FeedbackForm.jsx";
import LibraryView from "./views/LibraryView.jsx";
import ValueView from "./views/ValueView.jsx";
import InsightsView from "./views/InsightsView.jsx";
import PricesView from "./views/PricesView.jsx";
import FamilyView from "./views/FamilyView.jsx";
import BacklogView from "./views/BacklogView.jsx";

const LS_VIEW = "steamAssistant.view";

// Only allow Steam CDN URLs in CSS/image contexts to prevent CSS injection.
const STEAM_CDN = /^https:\/\/[^"'\s]*\.steamstatic\.com\b/;
const safeUrl = (u) => (typeof u === "string" && STEAM_CDN.test(u) ? u : null);
const LS_FAMILY = "steamAssistant.family";

export default function App() {
  const acc = useAccounts();
  const [view, setView] = useState(() => localStorage.getItem(LS_VIEW) || "library");
  const [familyIds, setFamilyIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_FAMILY)) || [];
    } catch {
      return [];
    }
  });
  useEffect(() => localStorage.setItem(LS_FAMILY, JSON.stringify(familyIds)), [familyIds]);
  const addMember = (sid) => setFamilyIds((f) => (f.includes(sid) ? f : [...f, sid]));
  const removeMember = (sid) => setFamilyIds((f) => f.filter((x) => x !== sid));
  const country = acc.region.cc.toUpperCase();
  const watch = useWatchlist(acc.activeId, country);
  const wl = useWatchlistPrices(watch.items, country);
  const theme = useTheme();
  const notif = useNotifications(watch.items, wl.prices);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [priceTarget, setPriceTarget] = useState(null);
  const [navOpen, setNavOpen] = useState(() => localStorage.getItem("steamAssistant.navOpen") !== "0");
  const [modal, setModal] = useState(null); // "help" | "feedback" | "support"

  // Shared search state for adding accounts (Welcome card + TopBar).
  const [searchQuery, setSearchQuery] = useState("");
  const searchBusy = Object.keys(acc.loading || {}).length > 0;
  const hasAccounts = acc.list.length > 0;
  const prevHasAccounts = useRef(hasAccounts);

  async function handleAddAccount(val) {
    await acc.addAccount(val);
    setSearchQuery("");
  }

  // When the first account is added, keep the ref true so we can animate.
  useEffect(() => { prevHasAccounts.current = hasAccounts; }, [hasAccounts]);

  useEffect(() => localStorage.setItem("steamAssistant.navOpen", navOpen ? "1" : "0"), [navOpen]);

  const currency = acc.region.currency;

  useEffect(() => {
    localStorage.setItem(LS_VIEW, view);
  }, [view]);

  // ⌘K / Ctrl-K opens the command palette.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const bg = acc.active?.profile;
  // The profile backdrop is a dark photo — skip it in light mode so dark text on
  // transparent areas stays readable.
  const showBackdrop = theme.mode !== "light";
  const bgWebm = showBackdrop ? safeUrl(bg?.appBackgroundVideoWebm) : null;
  const bgMp4 = showBackdrop ? safeUrl(bg?.appBackgroundVideoMp4) : null;
  const bgImage = showBackdrop ? safeUrl(bg?.appBackgroundImage) : null;
  const bgVideo = bgWebm || bgMp4;

  return (
    <div className="app-shell">
      <TopBar
        onToggleSidebar={() => setNavOpen((o) => !o)}
        onHelp={() => setModal("help")}
        onFeedback={() => setModal("feedback")}
        onSupport={() => setModal("support")}
        onAddAccount={handleAddAccount}
        loading={acc.loading}
        showSearch={hasAccounts}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />
      <div className={`layout ${navOpen ? "" : "nav-collapsed"}`}>
      {bgVideo ? (
        <>
          {/* key forces the video to reload when the active account changes */}
          <video className="app-backdrop-video" key={bgVideo} autoPlay loop muted playsInline poster={bgImage || undefined}>
            {bgWebm && <source src={bgWebm} type="video/webm" />}
            {bgMp4 && <source src={bgMp4} type="video/mp4" />}
          </video>
          <div className="app-backdrop-scrim" />
        </>
      ) : bgImage ? (
        <div
          className="app-backdrop"
          style={{
            backgroundImage: `linear-gradient(rgba(14,18,24,0.4), rgba(14,18,24,0.56)), url("${bgImage}")`,
          }}
        />
      ) : null}
      <Sidebar
        view={view}
        onView={setView}
        list={acc.list}
        activeId={acc.activeId}
        onActive={acc.setActiveId}
        onRemove={acc.removeAccount}
        onRefresh={acc.refreshActive}
        refreshing={acc.active ? Boolean(acc.loading[acc.activeId]) : false}
        loading={acc.loading}
        progress={acc.progress}
        errors={acc.errors}
        region={acc.region}
        onRegion={acc.changeRegion}
        watchAlerts={wl.alertCount}
        themeMode={theme.mode}
        onThemeMode={theme.setMode}
        accent={theme.accent}
        onAccent={theme.setAccent}
      />

      <main className="main">
        {!hasAccounts ? (
          <Welcome
            loading={acc.anyLoading}
            progress={acc.progress}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onAddAccount={handleAddAccount}
            searchBusy={searchBusy}
          />
        ) : view === "library" ? (
          <LibraryView account={acc.active} />
        ) : view === "value" ? (
          <ValueView account={acc.active} currency={currency} />
        ) : view === "insights" ? (
          <InsightsView account={acc.active} currency={currency} />
        ) : view === "prices" ? (
          <PricesView
            country={country}
            currency={currency}
            library={acc.active?.games || []}
            steamid={acc.active?.steamid}
            watch={watch}
            watchPrices={wl.prices}
            target={priceTarget}
            alertsEnabled={notif.enabled}
            onToggleAlerts={notif.toggle}
          />
        ) : view === "family" ? (
          <FamilyView
            list={acc.list}
            familyIds={familyIds}
            onAddMember={addMember}
            onRemoveMember={removeMember}
            currency={currency}
          />
        ) : view === "backlog" ? (
          <BacklogView account={acc.active} />
        ) : null}

        {hasAccounts && !acc.active && (view === "library" || view === "value" || view === "insights" || view === "backlog") && (
          <div className="empty-panel">
            <p>Select an account from the sidebar to see this view.</p>
          </div>
        )}
      </main>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        games={acc.active?.games || []}
        onPick={(g) => {
          setView("prices");
          setPriceTarget({ appid: g.appid, title: g.name });
          setCmdOpen(false);
        }}
      />
      </div>

      {modal === "help" && (
        <Modal title="Help" onClose={() => setModal(null)}>
          <div className="modal-placeholder">Help & guides are coming soon.</div>
        </Modal>
      )}
      {modal === "feedback" && (
        <Modal title="Send feedback" onClose={() => setModal(null)}>
          <FeedbackForm />
        </Modal>
      )}
      {modal === "support" && (
        <Modal title="Support Us" onClose={() => setModal(null)}>
          <div className="modal-placeholder">Ways to support the project are coming soon.</div>
        </Modal>
      )}
    </div>
  );
}

function Welcome({ loading, progress, searchQuery, onSearchChange, onAddAccount, searchBusy }) {
  const active = Object.values(progress || {})[0];

  async function handleSubmit(e) {
    e.preventDefault();
    const val = searchQuery.trim();
    if (!val) return;
    await onAddAccount(val);
  }

  return (
    <div className="welcome">
      <div className="welcome-card">
        <span className="welcome-logo">
          <img src="/logo.jpg" alt="Ludus" width="60" height="60" style={{ borderRadius: 14 }} />
        </span>
        <h1>Ludus</h1>
        <p>
          A companion for your Steam library. Sort, value, and track prices on
          your games, share family libraries, and manage your backlog.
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
          <form className="welcome-search" onSubmit={handleSubmit}>
            <div className="welcome-search-input-wrap">
              <Icon name="search" size={18} className="welcome-search-icon" />
              <input
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="SteamID64, vanity name, or profile URL"
                className="welcome-search-input"
                disabled={searchBusy}
                autoFocus
              />
            </div>
            <button type="submit" className="welcome-search-btn" disabled={searchBusy || !searchQuery.trim()}>
              {searchBusy ? "Loading…" : "Get started"}
            </button>
            <p className="muted small" style={{ marginTop: 12 }}>
              The target profile's <strong>game details</strong> must be set to Public in Steam privacy settings.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
