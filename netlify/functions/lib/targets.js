// Weekly "where to send the team" list for slow hail stretches.
// Ranks places on the Front Range that had hail in the last 12 months. Many policies set a one-year
// notice window for wind and hail claims, so older storms get a "deadline close" tag. This is a
// ranking aid, not a promise of damage or approval; always check the homeowner's own policy.
import { getStore } from "@netlify/blobs";
import { daysBetween, scoreArea, ymd } from "./history.js";
import { fetchLSR, fetchSPC, mergeReports } from "./sources.js";
import { milesFromLoveland, nearBonus } from "./loveland.js";

export const FRONT_RANGE = { latMin: 38.0, latMax: 41.0, lonMin: -106.0, lonMax: -104.0 };
const SIZE_PTS = [[2.5, 9], [2.0, 8], [1.75, 7], [1.5, 6], [1.25, 5], [1.0, 4], [0.75, 2], [0, 1]];
const sizePts = (s) => (SIZE_PTS.find(([min]) => s >= min) || [0, 1])[1];

export function rankTargets(reports, { minSize = 0.75, today = new Date(), limit = 12 } = {}) {
  const groups = new Map();
  for (const r of reports) {
    if (r.sizeInches < minSize - 0.001) continue;
    if (r.lat < FRONT_RANGE.latMin || r.lat > FRONT_RANGE.latMax || r.lon < FRONT_RANGE.lonMin || r.lon > FRONT_RANGE.lonMax) continue;
    const key = `${r.location}|${r.county}|${r.state}`;
    const g = groups.get(key) || { name: r.location || r.county || "Unnamed spot", county: r.county, state: r.state, count: 0, max: 0, newest: "", lat: r.lat, lon: r.lon };
    g.count++;
    (g.reports ||= []).push({ date: r.date, size: r.sizeInches });
    if (r.date > g.newest) g.newest = r.date;
    if (r.sizeInches > g.max) { g.max = r.sizeInches; g.lat = r.lat; g.lon = r.lon; }
    groups.set(key, g);
  }
  const out = [];
  for (const g of groups.values()) {
    const age = Math.floor((today - new Date(g.newest + "T00:00:00Z")) / 86400000);
    const daysLeft = 365 - age;
    // Closer to the one-year mark means the homeowner's window is closing: rank it up a little.
    const urgency = age >= 270 ? 2 : age >= 180 ? 1 : 0;
    const priority = sizePts(g.max) + Math.min(g.count, 5) * 0.4 + urgency;
    const reports = (g.reports || []).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30);
    // A smaller, less-reported storm: other crews may have skipped it. A hint only, not a promise.
    const quiet = g.max <= 1.25 && g.count <= 3;
    const miles = milesFromLoveland(g.lat, g.lon);
    const score = Math.round((priority + nearBonus(miles)) * 10) / 10;
    out.push({ ...g, reports, quiet, miles, score, ageDays: age, daysLeft, priority: Math.round(priority * 10) / 10,
      tag: daysLeft <= 0 ? "past 1 year" : age >= 270 ? "deadline close" : age >= 180 ? "act soon" : "recent" });
  }
  return out.filter((g) => g.ageDays <= 400).sort((a, b) => b.score - a.score || b.max - a.max).slice(0, limit);
}

export async function buildTargets({ minSize = 0.75, budgetMs = 14000 } = {}) {
  const today = new Date();
  const to = ymd(today);
  const from = ymd(new Date(today.getTime() - 364 * 86400000));
  const store = getStore("storm-history");
  const [spc, lsr] = await Promise.all([fetchSPC(from, to, store, budgetMs), fetchLSR(from, to)]);
  const all = mergeReports([spc.reports, lsr.reports]);
  const pool = rankTargets(all, { minSize, today, limit: 60 });
  const targets = pool.slice(0, 12);
  const notLoaded = spc.status && spc.status.partial ? spc.status.detail || "some days not loaded yet" : "";
  return { builtAt: today.toISOString(), from, to, minSize, area: "Front Range", daysChecked: daysBetween(from, to).length, notLoaded, targets, pool };
}

export const TARGETS_PATH = "targets/latest";

export async function saveTargets(db, doc) {
  const s = JSON.stringify(doc);
  await db.sql`INSERT INTO desk_docs (path, data, updated_at) VALUES (${TARGETS_PATH}, ${s}::jsonb, NOW())
    ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
}

export function emailHtml(doc, site) {
  const rows = doc.targets.map((t) => `
    <div style="padding:10px 0;border-top:1px solid #2a3a52;">
      <b>${t.name}${t.county ? ", " + t.county + " Co." : ""}</b> · ${t.max}" max hail · ${t.count} report${t.count === 1 ? "" : "s"} · ${t.newest}<br>
      <span style="color:#9fb3cc;font-size:12px;">${t.tag}${t.daysLeft > 0 ? ` · about ${t.daysLeft} days to the one-year mark` : ""}</span>
      · <a style="color:#60a5fa;" href="https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lon}">Directions</a>
    </div>`).join("");
  return `<div style="font-family:Arial,sans-serif;background:#0b1220;color:#eaf2ff;padding:24px;">
    <h2 style="margin:0 0 6px;">Where to send the team this week</h2>
    <p style="color:#9fb3cc;margin:0 0 8px;">Hail of ${doc.minSize}" or more on the Front Range in the last 12 months. A report is a point, so scout the streets around it.</p>
    ${rows || "<p>No places matched.</p>"}
    ${doc.notLoaded ? `<p style="color:#f59e0b;font-size:12px;">Partial data: ${doc.notLoaded}. It fills in on the next run.</p>` : ""}
    <p style="color:#9fb3cc;font-size:12px;margin-top:14px;">Many policies set a one-year notice window for wind and hail claims. Check the homeowner's own policy. Never promise coverage.</p>
    <p><a href="${site}/desk.html" style="color:#60a5fa;">Open the Manager Desk →</a></p></div>`;
}

