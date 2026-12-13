// Work areas: street lists, home age, commercial buildings and door counts around a hail spot.
// Data comes from OpenStreetMap (Overpass) and the Census Bureau. Both are free and incomplete:
// street names and building counts are only as good as the map, so numbers are estimates the manager can edit.
const UA = { "User-Agent": "GoodKnightStormCommand/1.0 (ahughes@gkrmail.com)" };
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const MI_TO_M = 1609.344;

async function getJson(url, opts = {}, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { ...UA, ...(opts.headers || {}) } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function overpass(query, ms = 12000) {
  let err;
  for (const u of OVERPASS) {
    try {
      return await getJson(u, { method: "POST", body: "data=" + encodeURIComponent(query), headers: { "Content-Type": "application/x-www-form-urlencoded" } }, ms);
    } catch (e) { err = e; }
  }
  throw err;
}

export function slugify(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); }

export function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function polyAreaM2(geom) {
  if (!geom || geom.length < 3) return 0;
  const R = 6371000, rad = Math.PI / 180, lat0 = geom[0].lat * rad;
  let s = 0;
  for (let i = 0; i < geom.length; i++) {
    const a = geom[i], b = geom[(i + 1) % geom.length];
    const x1 = a.lon * rad * R * Math.cos(lat0), y1 = a.lat * rad * R;
    const x2 = b.lon * rad * R * Math.cos(lat0), y2 = b.lat * rad * R;
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

// Street names (with how many mapped segments each has) and an estimate of single-family homes.
export async function scoutArea(lat, lon, radiusMi = 0.5) {
  const r = Math.round(radiusMi * MI_TO_M);
  const out = { streets: [], estDoors: null, homeYear: null, homeAgeYears: null, notes: [] };
  const streetQ = `[out:json][timeout:20];way["highway"~"^(residential|tertiary|unclassified|living_street|secondary)$"]["name"](around:${r},${lat},${lon});out tags;`;
  const homeQ = `[out:json][timeout:20];way["building"~"^(house|residential|detached|semidetached_house|terrace)$"](around:${r},${lat},${lon});out count;`;
  const [st, hm, yr] = await Promise.allSettled([overpass(streetQ), overpass(homeQ), medianYearBuilt(lat, lon)]);
  if (st.status === "fulfilled") {
    const m = new Map();
    for (const e of st.value.elements || []) { const n = e.tags && e.tags.name; if (n) m.set(n, (m.get(n) || 0) + 1); }
    out.streets = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14).map(([name, segments]) => ({ name, segments }));
    if (!out.streets.length) out.notes.push("No named streets found on the map here.");
  } else out.notes.push("Street list not available right now.");
  if (hm.status === "fulfilled") {
    const c = hm.value.elements && hm.value.elements[0] && hm.value.elements[0].tags;
    const n = c ? Number(c.total || c.ways || 0) : 0;
    if (n > 0) out.estDoors = n; else out.notes.push("The map has no house outlines here. Enter your own door estimate.");
  } else out.notes.push("Home count not available right now.");
  if (yr.status === "fulfilled" && yr.value) {
    out.homeYear = yr.value;
    out.homeAgeYears = new Date().getFullYear() - yr.value;
  } else out.notes.push("Home age not available for this area.");
  return out;
}

// Census Bureau: median year homes were built in the census tract that holds this point (ACS 5-year).
export async function medianYearBuilt(lat, lon) {
  const g = await getJson(`https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${lon}&y=${lat}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`, {}, 8000);
  const tract = g && g.result && g.result.geographies && (g.result.geographies["Census Tracts"] || [])[0];
  if (!tract) return null;
  return medianYearFromTract({ state: tract.STATE, county: tract.COUNTY, tract: tract.TRACT });
}

export async function medianYearFromTract({ state, county, tract }) {
  const d = await getJson(`https://api.census.gov/data/2023/acs/acs5?get=B25035_001E&for=tract:${tract}&in=state:${state}%20county:${county}`, {}, 8000);
  const v = Number(d && d[1] && d[1][0]);
  return Number.isFinite(v) && v > 1800 && v <= new Date().getFullYear() ? v : null;
}

// Large commercial buildings near a point, from the map. Needs 15,000+ square feet by default.
export async function commercialNear(lat, lon, radiusMi = 1.5, minSqFt = 15000, limit = 25) {
  const r = Math.round(radiusMi * MI_TO_M);
  const q = `[out:json][timeout:25];way["building"~"^(commercial|retail|industrial|warehouse|office|supermarket|church|school|hotel|apartments)$"](around:${r},${lat},${lon});out tags geom 200;`;
  const j = await overpass(q, 20000);
  const list = [];
  for (const e of j.elements || []) {
    const sq = Math.round(polyAreaM2(e.geometry) * 10.7639);
    if (sq < minSqFt) continue;
    const g = e.geometry || [];
    const clat = g.reduce((a, p) => a + p.lat, 0) / (g.length || 1), clon = g.reduce((a, p) => a + p.lon, 0) / (g.length || 1);
    const t = e.tags || {};
    const addr = [[t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" "), t["addr:city"]].filter(Boolean).join(", ");
    list.push({
      id: e.id, name: t.name || t.operator || "", type: t.building, address: addr, sqft: sq,
      lat: Math.round(clat * 1e5) / 1e5, lon: Math.round(clon * 1e5) / 1e5,
      phone: t.phone || t["contact:phone"] || "", website: t.website || t["contact:website"] || "",
    });
  }
  return list.sort((a, b) => b.sqft - a.sqft).slice(0, limit);
}

// Door counts from the app's own pins inside the area.
export function doorStats(area, doors) {
  const r = (area.radiusMi || 0.5) * MI_TO_M, since = area.createdAt ? new Date(area.createdAt).getTime() : 0;
  let knocked = 0, appts = 0, sold = 0;
  for (const d of doors) {
    if (new Date(d.created_at).getTime() < since) continue;
    if (haversineM(area.lat, area.lon, Number(d.lat), Number(d.lon)) > r) continue;
    knocked++;
    if (d.status === "appointment") appts++;
    if (d.status === "sold") { sold++; appts++; }
  }
  return { knocked, appts, sold };
}

export function progress(area, auto) {
  const m = area.manual || {};
  const knocked = auto.knocked + (m.doors || 0);
  const est = area.estDoors || 0;
  return {
    knocked, appts: auto.appts + (m.appts || 0), signed: auto.sold + (m.signed || 0), replaced: m.replaced || 0,
    pct: est > 0 ? Math.min(100, Math.round((knocked / est) * 100)) : null,
  };
}
