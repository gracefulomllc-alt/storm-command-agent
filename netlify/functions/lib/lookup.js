// Address / ZIP lookup: hail and wind reports, NWS warnings, FEMA declarations and home age around a point.
// Everything here is public weather and census data. Insurance claim data is NOT public, so this shows
// where storms were reported, not who filed or was paid. A report is a point; no report is not proof of no hail.
import { haversineM, medianYearFromTract } from "./areas.js";
import { mergeReports } from "./sources.js";

const UA = { "User-Agent": "GoodKnightStormCommand/1.0 (ahughes@gkrmail.com)" };
const M_PER_MI = 1609.344;
const IEM = "https://mesonet.agron.iastate.edu";

async function getJson(url, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: UA });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const ymd = (d) => d.toISOString().slice(0, 10);

function geosFrom(g) {
  const tract = g && (g["Census Tracts"] || [])[0], county = g && (g["Counties"] || [])[0];
  return { state: (tract && tract.STATE) || (county && county.STATE) || "", county: (tract && tract.COUNTY) || (county && county.COUNTY) || "", countyName: (county && county.NAME) || "", tract: (tract && tract.TRACT) || "" };
}

async function censusGeos(lat, lon) {
  const g = await getJson(`https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${lon}&y=${lat}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`);
  return geosFrom(g && g.result && g.result.geographies);
}

// ZIP code or street address -> point. Returns null if nothing matched.
export async function geocode(q) {
  q = String(q || "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (q.length < 3) return null;
  let hit = null;
  if (/^\d{5}(-\d{4})?$/.test(q)) {
    const j = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&postalcode=${q.slice(0, 5)}&country=us&limit=1`);
    if (j && j[0]) hit = { lat: parseFloat(j[0].lat), lon: parseFloat(j[0].lon), label: "ZIP " + q.slice(0, 5) + " (center of the ZIP)", kind: "zip" };
  } else {
    try {
      const c = await getJson(`https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=${encodeURIComponent(q)}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`);
      const m = c && c.result && c.result.addressMatches && c.result.addressMatches[0];
      if (m) hit = { lat: m.coordinates.y, lon: m.coordinates.x, label: m.matchedAddress, kind: "address", geos: geosFrom(m.geographies) };
    } catch {}
    if (!hit) {
      const j = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=us&limit=1`);
      if (j && j[0]) hit = { lat: parseFloat(j[0].lat), lon: parseFloat(j[0].lon), label: j[0].display_name, kind: "street" };
    }
  }
  if (!hit || !Number.isFinite(hit.lat) || !Number.isFinite(hit.lon)) return null;
  if (!hit.geos || !hit.geos.county) { try { hit.geos = await censusGeos(hit.lat, hit.lon); } catch { hit.geos = hit.geos || {}; } }
  return hit;
}

// NWS local storm reports for a box around the point. Hail and wind come from one request.
export async function fetchLsrBox(lat, lon, radiusMi, from, to) {
  const dLat = radiusMi / 69 + 0.01, dLon = radiusMi / (69 * Math.cos((lat * Math.PI) / 180)) + 0.01;
  const q = new URLSearchParams({ west: lon - dLon, east: lon + dLon, south: lat - dLat, north: lat + dLat, sts: `${from}T00:00Z`, ets: `${to}T23:59Z` });
  const data = await getJson(`${IEM}/geojson/lsr.geojson?${q}`, 14000);
  const hail = [], wind = [];
  for (const f of data.features || []) {
    const p = f.properties || {};
    const label = String(p.typetext || p.type || "").toUpperCase();
    const [flon, flat] = (f.geometry && f.geometry.coordinates) || [];
    if (typeof flat !== "number") continue;
    const base = { date: String(p.valid || "").slice(0, 10), lat: flat, lon: flon, location: p.city || p.county || "", county: p.county || "", state: p.state || "", remark: String(p.remark || "").slice(0, 160), source: "lsr" };
    if (label.includes("HAIL") || p.type === "H") {
      const size = parseFloat(p.magnitude);
      if (size > 0) hail.push({ ...base, sizeInches: size });
    } else if ((label.includes("WND") || label.includes("WIND")) && !label.includes("MARINE")) {
      let mph = parseFloat(p.magnitude);
      if (!(mph > 0)) mph = null; else if (/KT|KNOT/i.test(String(p.unit || ""))) mph = Math.round(mph * 1.15078);
      const damage = label.includes("DMG") || label.includes("DAMAGE");
      if ((mph !== null && mph >= 58) || damage) wind.push({ ...base, mph, damage, kind: damage ? "wind damage" : "wind gust" });
    }
  }
  return { hail, wind };
}

export async function fetchWarnings(lat, lon, from, to) {
  const j = await getJson(`${IEM}/json/sbw_by_point.py?lat=${lat}&lon=${lon}&sdate=${from}&edate=${to}`, 10000);
  return (j.sbws || []).filter((w) => (w.phenomena === "SV" || w.phenomena === "TO") && w.significance === "W")
    .map((w) => ({ date: String(w.issue || "").slice(0, 10), type: w.phenomena === "TO" ? "Tornado Warning" : "Severe Thunderstorm Warning",
      hailTag: w.issue_hailtag ?? null, windTag: w.issue_windtag ?? null, damageTag: w.issue_thunderstormdamagetag || w.issue_damagetag || null, wfo: w.wfo }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function fetchFema(geos) {
  if (!geos || !geos.state || !geos.county) return [];
  const filter = `fipsStateCode eq '${geos.state}' and fipsCountyCode eq '${geos.county}'`;
  const url = `https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries?$filter=${encodeURIComponent(filter)}&$orderby=declarationDate%20desc&$top=60&$select=disasterNumber,declarationTitle,incidentType,declarationDate,incidentBeginDate,designatedArea`;
  const j = await getJson(url, 10000);
  const cutoff = ymd(new Date(Date.now() - 5 * 365 * 86400000));
  const seen = new Set(), out = [];
  for (const d of j.DisasterDeclarationsSummaries || []) {
    const date = String(d.declarationDate || "").slice(0, 10);
    if (date < cutoff || seen.has(d.disasterNumber)) continue;
    if (!/storm|tornado|wind|hail/i.test(`${d.incidentType} ${d.declarationTitle}`)) continue;
    seen.add(d.disasterNumber);
    out.push({ number: d.disasterNumber, title: d.declarationTitle, type: d.incidentType, date, begin: String(d.incidentBeginDate || "").slice(0, 10) });
  }
  return out.slice(0, 8);
}

function near(list, lat, lon, maxMi) {
  return list.map((r) => ({ ...r, distMi: Math.round((haversineM(lat, lon, r.lat, r.lon) / M_PER_MI) * 10) / 10 })).filter((r) => r.distMi <= maxMi).sort((a, b) => (a.date < b.date ? 1 : -1));
}
const within = (list, mi) => list.filter((r) => r.distMi <= mi).length;

// spcFetch is injected so tests need no network or blob store.
export async function lookupPoint(hit, { today = new Date(), spcFetch = null } = {}) {
  const from = ymd(new Date(today.getTime() - 730 * 86400000)), to = ymd(today);
  const notes = [];
  const [lsr, spc, sbw, fema, year] = await Promise.allSettled([
    fetchLsrBox(hit.lat, hit.lon, 5, from, to),
    spcFetch ? spcFetch(from, to) : Promise.resolve({ reports: [], status: {} }),
    fetchWarnings(hit.lat, hit.lon, from, to),
    fetchFema(hit.geos),
    hit.geos && hit.geos.tract ? medianYearFromTract(hit.geos) : Promise.resolve(null),
  ]);
  let hailRaw = [], windRaw = [];
  if (lsr.status === "fulfilled") { hailRaw.push(...lsr.value.hail); windRaw = lsr.value.wind; } else notes.push("NWS local storm reports did not answer, so hail and wind results may be missing. Try again.");
  if (spc.status === "fulfilled") { hailRaw.push(...spc.value.reports); if (spc.value.status && spc.value.status.partial) notes.push("Some older NOAA daily hail files were not loaded yet; the NWS reports still cover those days."); }
  const hail = near(mergeReports([hailRaw.filter((r) => r.date >= from && r.date <= to)]), hit.lat, hit.lon, 5).map((r) => ({ date: r.date, sizeInches: r.sizeInches, distMi: r.distMi, location: r.location, sources: r.sources }));
  const wind = near(windRaw, hit.lat, hit.lon, 5).map((r) => ({ date: r.date, mph: r.mph, kind: r.kind, distMi: r.distMi, location: r.location, remark: r.remark }));
  const warnings = sbw.status === "fulfilled" ? sbw.value : (notes.push("Warning history is not available right now."), []);
  const declarations = fema.status === "fulfilled" ? fema.value : (notes.push("Federal declarations are not available right now."), []);
  const homeYear = year.status === "fulfilled" ? year.value : null;
  const max = (a, k) => a.reduce((m, r) => Math.max(m, r[k] || 0), 0);
  const h3 = hail.filter((r) => r.distMi <= 3), w3 = wind.filter((r) => r.distMi <= 3);
  const newest3 = h3[0] || null;
  const ageDays = newest3 ? Math.floor((today - new Date(newest3.date + "T00:00:00Z")) / 86400000) : null;
  return {
    query: { lat: hit.lat, lon: hit.lon, label: hit.label, kind: hit.kind, county: hit.geos && hit.geos.countyName ? hit.geos.countyName : "" },
    from, to,
    hail: { r1: within(hail, 1), r3: within(hail, 3), r5: hail.length, max3: max(h3, "sizeInches"), newest3, ageDays, list: hail.slice(0, 40) },
    wind: { r1: within(wind, 1), r3: within(wind, 3), r5: wind.length, maxMph3: max(w3, "mph"), list: wind.slice(0, 40) },
    warnings: warnings.slice(0, 30), warningCount: warnings.length,
    declarations,
    homeYear, homeAgeYears: homeYear ? today.getFullYear() - homeYear : null,
    notes, asOf: ymd(today),
  };
}
