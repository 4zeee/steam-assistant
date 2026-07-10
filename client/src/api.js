export async function fetchLibrary(steamid, cc) {
  const qs = new URLSearchParams({ steamid });
  if (cc) qs.set("cc", cc);
  const res = await fetch(`/api/library?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function fetchBacklog(steamid) {
  const res = await fetch(`/api/backlog?steamid=${encodeURIComponent(steamid)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data; // { statuses, backlog: { appid: {status, updatedAt} } }
}

export async function priceConfig() {
  const res = await fetch("/api/price/config");
  return res.json();
}

export async function searchPrices(q) {
  const res = await fetch(`/api/price/search?q=${encodeURIComponent(q)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.results || [];
}

export async function submitFeedback(payload) {
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function fetchRarest(steamid) {
  const res = await fetch(`/api/rarest?steamid=${encodeURIComponent(steamid)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.achievements || [];
}

export async function fetchWishlist(steamid, country) {
  const qs = new URLSearchParams({ steamid });
  if (country) qs.set("cc", country);
  const res = await fetch(`/api/wishlist?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.games || [];
}

export async function fetchBulkPrices(items, country) {
  const res = await fetch(`/api/prices/bulk?cc=${country || ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.prices || {};
}

export async function fetchPrice({ appid, id, title, country }) {
  const qs = new URLSearchParams();
  if (appid) qs.set("appid", appid);
  if (id) qs.set("id", id);
  if (title) qs.set("title", title);
  if (country) qs.set("country", country);
  const res = await fetch(`/api/price?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function saveBacklog(steamid, appid, patch) {
  const res = await fetch(`/api/backlog`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ steamid, appid, ...patch }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
