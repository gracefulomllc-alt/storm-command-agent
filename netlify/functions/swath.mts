// Hail map data for any date range (max 31 days), CO/WY.
// Free provider: NOAA + NWS reports merged, drawn client-side as size-scaled zones.
// Paid hook: if HAIL_FEED_URL (+ optional HAIL_FEED_KEY) is set, we also request
//   GET {HAIL_FEED_URL}?from=&to=&bbox=minLon,minLat,maxLon,maxLat   (Bearer key)
// and expect GeoJSON polygons with a numeric property "size" (inches).
import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { daysBetween, ymd } from "./lib/history.js";
import { fetchLSR, fetchSPC, mergeReports } from "./lib/sources.js";

const MAX_SPAN = 31;

export default async (req: Request) => {
  const url = new URL(req.url);
  const to = url.searchParams.get("to") || ymd(new Date());
  let from = url.searchParams.get("from");
  if (!from) { const d = new Date(to + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 6); from = ymd(d); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return Response.json({ error: "bad dates" }, { status: 400 });
  if (daysBetween(from, to).length > MAX_SPAN) return Response.json({ error: `Pick ${MAX_SPAN} days or fewer` }, { status: 400 });
  try {
    const store = getStore("storm-history");
    const [spc, lsr] = await Promise.all([fetchSPC(from, to, store), fetchLSR(from, to)]);
    const reports = mergeReports([spc.reports, lsr.reports])
      .filter((r: any) => r.lat > 36.5 && r.lat < 45.5 && r.lon > -112 && r.lon < -101)
      .map((r: any) => ({ lat: r.lat, lon: r.lon, size: r.sizeInches, date: r.date, place: r.location || r.county || "", sources: r.sources }));
    const statuses = [spc.status, lsr.status];
    let polygons: any = null;
    const feed = Netlify.env.get("HAIL_FEED_URL");
    if (feed) {
      try {
        const key = Netlify.env.get("HAIL_FEED_KEY");
        const res = await fetch(`${feed}?from=${from}&to=${to}&bbox=-112,36.5,-101,45.5`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        polygons = await res.json();
        statuses.push({ id: "feed", name: "Paid hail feed", ok: true, detail: `${(polygons.features || []).length} swaths` });
      } catch (e: any) {
        statuses.push({ id: "feed", name: "Paid hail feed", ok: false, detail: e.message });
      }
    }
    return Response.json({ from, to, reports, polygons, statuses });
  } catch (err: any) {
    console.error("swath error:", err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config = { path: "/api/swath" };
