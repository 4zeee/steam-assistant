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

## Deploying publicly

The app is designed as an **anonymous, read-only** tool: it only shows public
Steam data, keeps no user accounts, and stores no per-user data on the server
(the backlog and watchlist live in the browser). In production, one Node process
serves both the API and the built client from the **same origin**.

**With Docker (recommended — works on Render, Fly.io, Railway, any container host):**
```bash
docker build -t steam-assistant .
docker run -p 3001:3001 \
  -e NODE_ENV=production \
  -e STEAM_API_KEY=... \
  -e ITAD_API_KEY=... \
  steam-assistant
```
Set the keys as **platform environment variables / secrets** — never commit them.
The host's proxy provides HTTPS; the app trusts it, redirects HTTP→HTTPS, and
sends HSTS.

**Without Docker:** `npm run build` (builds the client) then
`NODE_ENV=production STEAM_API_KEY=... ITAD_API_KEY=... npm start`.

**Feedback to your inbox:** set the `SMTP_*` + `FEEDBACK_TO` env vars (see
`server/.env.example`) and feedback submissions are emailed to you with the
sender's address as `Reply-To`. Every submission is also written to
`CACHE_DIR/feedback.jsonl` as a durable backup; if SMTP is unset, that log is the
only record. Email failures never fail a submission.

Recommended host: **Fly.io** or **Render** — both give automatic HTTPS, env-var
secrets, and deploy-from-git, and run the Dockerfile as-is. Ready-made configs are
included:

- **Fly.io** (`fly.toml`, with a persistent volume for the cache):
  ```bash
  fly launch --no-deploy --copy-config     # rename `app` first
  fly volumes create steam_assistant_data --size 1
  fly secrets set STEAM_API_KEY=xxx ITAD_API_KEY=xxx
  fly deploy
  ```
- **Render** (`render.yaml` blueprint) — set the two keys in the dashboard; the
  persistent disk needs a paid instance type.

### Handling traffic (so you don't hit rate limits)

All responses for public read-only data send `Cache-Control` headers, and the
server-side cache directory is configurable — the two levers that matter:

1. **Put a CDN in front (Cloudflare, free).** Add a cache rule so `/api/*` respects
   origin `Cache-Control`. Repeat views of the same profile/game are then served
   from Cloudflare's edge and **never touch your server or your keys** — this
   absorbs the bulk of traffic. Errors aren't cacheable (headers are only sent on
   success), so failures never get "stuck."
2. **Give the cache a persistent home.** Set `CACHE_DIR` to a **mounted volume**
   (Fly volume / Render disk). Each game's metadata and prices are then fetched
   **once, ever** and reused across all users and restarts — turning Steam's
   per-IP store limit from a recurring problem into a one-time warm-up.
3. **Run a single instance** at launch — it keeps the disk cache effective and the
   built-in per-request concurrency limits + circuit breaker in control.

For larger multi-instance scale, point the cache at a shared **Redis** (e.g.
Upstash) instead of disk — `server/src/cache.js` is the one place to swap.

> ⚠️ **Shared-key limit:** all visitors' requests ultimately use *your* single
> Steam/ITAD keys (Steam allows ~100k calls/day per key). The CDN + persistent
> cache mean most traffic never reaches them, but a viral spike of *unique*
> profiles could still approach the cap — the app degrades gracefully; watch usage.

## Security

- **API keys stay on the server** — used only by the backend proxy, never sent to
  the browser or included in the client bundle. In production they come from the
  host's environment variables (locally from `server/.env`, which is gitignored).
- **Read-only server.** No user accounts and no per-user server state — the backlog
  and watchlist are stored in the browser. The only write endpoint is feedback,
  which is rate-limited and size-capped.
- **`helmet` + Content-Security-Policy** scoped to the exact CDNs the app uses
  (Steam / IsThereAnyDeal / Google Fonts); HSTS, `nosniff`, no framing, no
  `X-Powered-By`.
- **HTTPS** everywhere in production (HTTP→HTTPS redirect + trust-proxy for the
  host's TLS terminator).
- **Rate limiting** — a general cap plus tighter caps on the fan-out endpoints and
  the feedback write, to protect the shared upstream keys from abuse.
- **Input validation** — SteamIDs, appids and ITAD ids are validated before being
  interpolated into upstream URLs (guards against injection / SSRF); request bodies
  are capped and internal errors aren't leaked in production.
- **CORS** is same-origin in production (configurable via `APP_ORIGIN`) and limited
  to localhost in development.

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
