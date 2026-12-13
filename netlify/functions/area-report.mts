// Storm report for one work area, for the sales team to carry out. No tracking numbers and no homeowner data.
//   GET /api/area-report?id=<area id>
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();

export default async (req: Request) => {
  try {
    const id = new URL(req.url).searchParams.get("id") || "";
    const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = 'areas/current'`;
    const a = ((row && row.data && row.data.areas) || []).find((x: any) => x.id === id);
    if (!a) return Response.json({ error: "Report not found." }, { status: 404 });
    const newest = a.hail && a.hail.newest;
    const ageDays = newest ? Math.floor((Date.now() - new Date(newest + "T00:00:00Z").getTime()) / 86400000) : null;
    return Response.json({
      name: a.name, county: a.county, lat: a.lat, lon: a.lon, radiusMi: a.radiusMi || 0.5,
      hail: a.hail ? { max: a.hail.max, count: a.hail.count, newest, reports: a.hail.reports || [], quiet: !!a.hail.quiet } : null,
      ageDays, daysLeft: ageDays === null ? null : 365 - ageDays,
      homeYear: a.homeYear || null, homeAgeYears: a.homeAgeYears || null,
      streets: (a.streets || []).map((s: any) => s.name), asOf: new Date().toISOString().slice(0, 10),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: any) {
    console.error("area-report error:", err.message);
    return Response.json({ error: "Could not load the report." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/area-report" };
