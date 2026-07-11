// Pure helpers for value stats, family-sharing math, and backlog auto-status.

export const money = (cents, currency = "USD") =>
  cents == null
    ? "–"
    : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

export const hours = (h) => (h > 0 ? `${h.toLocaleString()} h` : "–");

// ---- Backlog status ----
export const STATUS_META = {
  unplayed: { label: "Unplayed", color: "#8f98a0" },
  backlog: { label: "Backlog", color: "#c77dff" },
  in_progress: { label: "In Progress", color: "#66c0f4" },
  beaten: { label: "Beaten", color: "#e6b53d" },
  completed: { label: "Completed", color: "#66a832" },
  abandoned: { label: "Abandoned", color: "#c0392b" },
};

const TWO_HOURS_MIN = 120;

// Suggested status from playtime + recency. `recentSet` is the set of appids the
// player has most-recently played (the "recent 5").
//   100% achievements      -> completed
//   never played (0 min)   -> unplayed  (kept separate from abandoned)
//   >= 2 h                  -> in progress
//   < 2 h & recently played -> in progress
//   < 2 h & not recent      -> abandoned
export function autoStatus(game, recentSet) {
  if (game.completion != null && game.completion >= 100) return "completed";
  const mins = game.playtimeForever || 0;
  if (mins === 0) return "unplayed";
  if (mins >= TWO_HOURS_MIN) return "in_progress";
  if (recentSet && recentSet.has(game.appid)) return "in_progress";
  return "abandoned";
}

// Effective status: manual override wins, otherwise the auto guess.
export function effectiveStatus(game, backlog, recentSet) {
  return backlog?.[game.appid]?.status || autoStatus(game, recentSet);
}

// The appids of the player's most-recently-played games (default top 5), by
// Steam's last-played timestamp, falling back to recent 2-week playtime.
export function recentlyPlayedSet(games, n = 5) {
  const byLast = games
    .filter((g) => (g.lastPlayed || 0) > 0)
    .sort((a, b) => b.lastPlayed - a.lastPlayed);
  const source = byLast.length
    ? byLast
    : games.filter((g) => (g.playtime2weeks || 0) > 0).sort((a, b) => b.playtime2weeks - a.playtime2weeks);
  return new Set(source.slice(0, n).map((g) => g.appid));
}

// ---- Account value stats ----
export function valueStats(games) {
  const priced = games.filter((g) => g.priceCents != null);
  const totalValueCents = priced.reduce((s, g) => s + g.priceCents, 0);
  const totalHours = games.reduce((s, g) => s + (g.playtimeHours || 0), 0);
  const played = games.filter((g) => (g.playtimeForever || 0) > 0);
  const neverPlayed = games.filter((g) => (g.playtimeForever || 0) === 0);
  const free = games.filter((g) => g.priceCents === 0);

  const withCompletion = games.filter((g) => g.completion != null);
  const avgCompletion = withCompletion.length
    ? withCompletion.reduce((s, g) => s + g.completion, 0) / withCompletion.length
    : null;

  // $/hour across the whole account
  const costPerHour = totalHours > 0 ? totalValueCents / 100 / totalHours : null;

  // Per-game value: paid games with playtime, cost ÷ hours (lower = better value).
  // Games under an hour are treated as a full hour so a 6-minute launch doesn't
  // produce a wildly inflated $/hr — the floor is 1 hour.
  const valued = played
    .filter((g) => g.priceCents > 0 && g.playtimeHours > 0)
    .map((g) => ({
      ...g,
      dollarsPerHour: g.priceCents / 100 / Math.max(1, g.playtimeHours),
    }));

  const N = 10; // how many to list in each highlight table
  const bestValues = [...valued].sort((a, b) => a.dollarsPerHour - b.dollarsPerHour).slice(0, N);
  const worstValues = [...valued].sort((a, b) => b.dollarsPerHour - a.dollarsPerHour).slice(0, N);

  // Money "sitting idle": priced games never launched.
  const unplayedValueCents = neverPlayed
    .filter((g) => g.priceCents != null)
    .reduce((s, g) => s + g.priceCents, 0);
  const priciestUnplayed = [...neverPlayed]
    .filter((g) => g.priceCents != null)
    .sort((a, b) => b.priceCents - a.priceCents)
    .slice(0, N);

  const mostPlayed = [...games]
    .filter((g) => (g.playtimeForever || 0) > 0)
    .sort((a, b) => (b.playtimeForever || 0) - (a.playtimeForever || 0))
    .slice(0, N);

  // Value at the all-time-low price of each game, and what you'd have saved.
  const lowPriced = games.filter((g) => g.lowestPriceCents != null);
  const totalLowValueCents = lowPriced.reduce((s, g) => s + g.lowestPriceCents, 0);
  const savingsCents = games
    .filter((g) => g.priceCents != null && g.lowestPriceCents != null)
    .reduce((s, g) => s + Math.max(0, g.priceCents - g.lowestPriceCents), 0);

  return {
    totalGames: games.length,
    pricedCount: priced.length,
    unpricedCount: games.length - priced.length,
    totalValueCents,
    totalLowValueCents,
    lowPricedCount: lowPriced.length,
    savingsCents,
    totalHours: Math.round(totalHours * 10) / 10,
    playedCount: played.length,
    neverPlayedCount: neverPlayed.length,
    freeCount: free.length,
    avgCompletion,
    costPerHour,
    bestValues,
    worstValues,
    unplayedValueCents,
    priciestUnplayed,
    mostPlayed,
  };
}

// ---- Family sharing ----
// accounts: [{ steamid, profile, games }]
export function familyStats(accounts) {
  const union = new Map(); // appid -> { game, owners:Set }
  for (const acc of accounts) {
    for (const g of acc.games) {
      const entry = union.get(g.appid) || { game: g, owners: new Set() };
      entry.owners.add(acc.steamid);
      // Prefer a record that has price/details filled in.
      if (g.priceCents != null) entry.game = g;
      union.set(g.appid, entry);
    }
  }

  const all = [...union.values()];
  const shared = all.filter((e) => e.owners.size > 1);
  const combinedValueCents = all.reduce(
    (s, e) => s + (e.game.priceCents != null ? e.game.priceCents : 0),
    0,
  );
  const combinedHours = accounts.reduce(
    (s, a) => s + a.games.reduce((t, g) => t + (g.playtimeHours || 0), 0),
    0,
  );

  const perAccount = accounts.map((acc) => {
    const unique = acc.games.filter((g) => union.get(g.appid)?.owners.size === 1);
    const uniqueValueCents = unique.reduce((s, g) => s + (g.priceCents != null ? g.priceCents : 0), 0);
    return {
      steamid: acc.steamid,
      name: acc.profile?.name || acc.steamid,
      avatar: acc.profile?.staticAvatar || acc.profile?.avatar,
      total: acc.games.length,
      unique: unique.length,
      uniqueValueCents,
    };
  });

  const commonValueCents = shared.reduce(
    (s, e) => s + (e.game.priceCents != null ? e.game.priceCents : 0),
    0,
  );

  return {
    accountCount: accounts.length,
    uniqueGames: union.size,
    duplicateGames: all.reduce((s, e) => s + (e.owners.size - 1), 0),
    sharedTitles: shared.length,
    combinedValueCents,
    commonValueCents,
    combinedHours: Math.round(combinedHours * 10) / 10,
    perAccount,
    unionAppIds: new Set(union.keys()),
  };
}

// ---- Analytics ----
export function genreStats(games) {
  const byGenre = new Map(); // genre -> { count, minutes }
  for (const g of games) {
    for (const genre of g.genres || []) {
      const e = byGenre.get(genre) || { genre, count: 0, minutes: 0 };
      e.count += 1;
      e.minutes += g.playtimeForever || 0;
      byGenre.set(genre, e);
    }
  }
  const all = [...byGenre.values()];
  return {
    byCount: [...all].sort((a, b) => b.count - a.count).slice(0, 10),
    byPlaytime: [...all]
      .map((e) => ({ ...e, hours: Math.round(e.minutes / 60) }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 10),
  };
}

export function completionBuckets(games) {
  const withAch = games.filter((g) => g.completion != null);
  const defs = [
    { label: "Not started (0%)", test: (c) => c === 0 },
    { label: "1–25%", test: (c) => c > 0 && c <= 25 },
    { label: "26–50%", test: (c) => c > 25 && c <= 50 },
    { label: "51–75%", test: (c) => c > 50 && c <= 75 },
    { label: "76–99%", test: (c) => c > 75 && c < 100 },
    { label: "Completed (100%)", test: (c) => c >= 100 },
  ];
  return defs.map((d) => ({ label: d.label, count: withAch.filter((g) => d.test(g.completion)).length }));
}

// ---- What to play next ----
export const ratingOf = (g) => g.reviewPercent ?? null;

export function recommendations(games) {
  const unplayed = games.filter((g) => (g.playtimeForever || 0) === 0);
  const gems = unplayed
    .filter((g) => ratingOf(g) != null)
    .sort((a, b) => ratingOf(b) - ratingOf(a))
    .slice(0, 8);
  const almostThere = games
    .filter((g) => g.completion != null && g.completion >= 60 && g.completion < 100)
    .sort((a, b) => b.completion - a.completion)
    .slice(0, 8);
  return { unplayedCount: unplayed.length, gems, almostThere };
}

// ---- Achievement showcase ----
export function achievementStats(games) {
  const withAch = games.filter((g) => g.achievementsTotal > 0);
  const perfect = withAch.filter((g) => g.completion >= 100);
  const totalEarned = withAch.reduce((s, g) => s + (g.achievementsAchieved || 0), 0);
  const totalPossible = withAch.reduce((s, g) => s + (g.achievementsTotal || 0), 0);
  const closest = withAch
    .filter((g) => g.completion < 100)
    .sort((a, b) => b.completion - a.completion)
    .slice(0, 10);
  return {
    gamesWithAchievements: withAch.length,
    perfectGames: perfect.length,
    totalEarned,
    totalPossible,
    overall: totalPossible ? Math.round((totalEarned / totalPossible) * 1000) / 10 : null,
    closest,
    perfectList: perfect.sort((a, b) => b.achievementsTotal - a.achievementsTotal).slice(0, 12),
  };
}

// ---- Compare two accounts ----
export function compareAccounts(a, b) {
  const aIds = new Set(a.games.map((g) => g.appid));
  const bIds = new Set(b.games.map((g) => g.appid));
  const common = a.games.filter((g) => bIds.has(g.appid));
  const aOnly = a.games.filter((g) => !bIds.has(g.appid));
  const bOnly = b.games.filter((g) => !aIds.has(g.appid));
  const hoursOf = (acc) => Math.round(acc.games.reduce((s, g) => s + (g.playtimeHours || 0), 0));
  const valueOf = (acc) => acc.games.reduce((s, g) => s + (g.priceCents || 0), 0);
  return {
    commonCount: common.length,
    aOnly,
    bOnly,
    aHours: hoursOf(a),
    bHours: hoursOf(b),
    aValueCents: valueOf(a),
    bValueCents: valueOf(b),
    // Most-played common games where the two players differ most.
    commonSorted: [...common].sort((x, y) => (y.playtimeForever || 0) - (x.playtimeForever || 0)).slice(0, 10),
  };
}

// How many NEW titles a candidate account would add to an existing family union.
export function newGamesIfAdded(candidateGames, familyUnionAppIds) {
  const fresh = candidateGames.filter((g) => !familyUnionAppIds.has(g.appid));
  const freshValueCents = fresh.reduce(
    (s, g) => s + (g.priceCents != null ? g.priceCents : 0),
    0,
  );
  return { count: fresh.length, valueCents: freshValueCents, games: fresh };
}
