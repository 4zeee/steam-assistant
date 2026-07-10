# 🎮 Steam Assistant

A Steam-themed companion web app. Add one or more accounts (by SteamID64, vanity
name, or profile URL) and explore their libraries through a sidebar of tools.

Accounts you add are remembered between sessions, and each one shows a Steam-style
profile hero (animated background, avatar frame, level, favorite badge).

## Features

### 🌍 Region / currency
Pick your Steam storefront region in the sidebar (US, UK, Eurozone, India, Japan, …).
All prices and value stats re-fetch and display in that region's currency.

### 📈 Price Tracker
Search any game (or pick from your library) for a **SteamDB-style price history graph**,
its **all-time low** (plus 1-year / 3-month lows), and **current prices across every store**.
Add games to a **watchlist** with an optional target price — it flags when a game hits your
target or its all-time low, and the sidebar shows a **deal-alert badge**. You can also
**import your Steam wishlist** in one click. Powered by the IsThereAnyDeal API.

### 🧭 Insights
Per-account analytics: **games & playtime by genre**, a **completion-distribution**
breakdown, a **"what to play next"** pick (unplayed, highly-rated — reshuffle for
more), a **recently-played** (last 2 weeks) strip, and an **achievement showcase**
(perfect games, total earned, closest to 100%).

### 📚 Library
The full owned-games list, **sortable** by Name, Publisher, Price, Metacritic,
Completion %, Playtime, or Release date (click a header; click again to flip).
Filter box narrows by name, publisher, or genre. **Export** the current view as CSV or JSON.

### 💰 Account Value
Portfolio-style stats for the active account:
- **Total library value** (current prices) plus **value at all-time lows** and the
  **potential savings** between them
- **Cost per hour played** — how much value you're getting from your money
- **Never-played count** and the **$ sitting idle** in unplayed games
- Average completion, total playtime, library size
- **Top-10 tables**: best value, worst value, most played, and priciest never-opened

### 👨‍👩‍👧 Family Sharing
Merges the libraries of every loaded account:
- **Unique games** playable across the family, **shared/duplicate** titles,
  combined value and playtime
- **Contribution by member** — how many unique titles each person brings
- **Compare two accounts** head-to-head — games in common, exclusives, playtime
- **"If we add this account…" simulator** — pick a candidate account and see
  exactly how many *new* games it would add to the family pool (and their value)

### ✅ Backlog
Tracks what you've finished:
- **Auto-detects** status from playtime + achievement %
  (100% → Completed, some → In Progress, none → Unplayed)
- **Override** any game with a status: Backlog, In Progress, Beaten, Completed,
  Abandoned — choices are **saved server-side**
- Filter tabs with live counts per status
- Set an **hours-to-beat** estimate per game for a **"time to clear your backlog"**
  total (manual, since HowLongToBeat no longer allows API access)

## Architecture

Steam's Web API can't be called directly from the browser (no CORS) and needs a
secret key, so this is a two-part app:

- **`server/`** — Express proxy. Resolves the Steam ID, fetches owned games, and
  enriches each game with store details (price, publisher, Metacritic, genres),
  per-user achievement completion, and community profile data (level, badge,
  animated background/avatar frame via the miniprofile endpoint). Results are
  cached to `server/.cache/` so reloads are fast (game details 7 days,
  achievements 6 hours). Backlog statuses persist in `server/.cache/backlog.json`.
- **`client/`** — Vite + React app: left sidebar + Library / Account Value /
  Family Sharing / Backlog views. Loaded accounts persist in `localStorage`.

## Setup

### 1. Get a free Steam Web API key
Register at <https://steamcommunity.com/dev/apikey> (any domain works, e.g. `localhost`).

### 2. Configure the server
```bash
cp server/.env.example server/.env
# then edit server/.env and paste your key into STEAM_API_KEY
```
For the **Price Tracker**, also register a free app at
<https://isthereanydeal.com/apps/my/> and paste the **API Key** into
`ITAD_API_KEY` (the OAuth Client ID/Secret are only needed for future
waitlist/collection features).

### 3. Install dependencies
```bash
npm run install:all
```

### 4. Run it (both server + client)
```bash
npm run dev
```
- Client: <http://localhost:5173>
- API: <http://localhost:3001>

## Usage

In the search box, enter any of:
- A **SteamID64** (17 digits, e.g. `76561197960287930`)
- A **vanity name** (e.g. `gabelogannewell`)
- A full **profile URL** (`https://steamcommunity.com/id/...` or `/profiles/...`)

> The target profile's **game details must be public** for owned games to load.
> Completion % also requires public achievement/game-stats visibility.

## Security

- **API keys stay on the server.** The Steam and IsThereAnyDeal keys live only in
  `server/.env` (gitignored) and are used solely by the backend proxy — they are
  never sent to the browser or included in the client bundle.
- The server **binds to `127.0.0.1`**, so it isn't reachable from other devices on
  your network.
- **CORS** is restricted to local origins; requests carry hardening headers
  (`nosniff`, `X-Frame-Options: DENY`, `no-referrer`) and the framework banner is
  disabled.
- A small **rate limit** and **input validation** (appids/ids validated before they
  reach upstream URLs) guard against abuse of the proxied keys.
- `server/.env` and `server/.cache/` (which includes any submitted feedback) are
  gitignored so nothing sensitive is committed.

## Notes & limits

- The Steam storefront API is rate-limited (~200 requests / 5 min). The server
  fetches with limited concurrency and caches aggressively; the **first** load of
  a large library may take a while, but subsequent loads are near-instant.
- Prices reflect the region set by `STEAM_COUNTRY_CODE` in `.env` (default `us`).
- Games with no achievements show "no achievements" for completion.

## Roadmap ideas

- Persistent DB cache (SQLite) instead of JSON files
- Filter by genre / price range / owned-but-never-played
- "What to play next" recommendations
- Wishlist + price-drop tracking
