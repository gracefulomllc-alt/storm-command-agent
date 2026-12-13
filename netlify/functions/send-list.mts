// Where to send the canvassers: a read-only, rep-safe list. No tracking numbers, no homeowner data.
//   GET /api/send-list
// Uses the manager's open work areas when there are any, otherwise the newest weekly targets.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { buildTargets, saveTargets, TARGETS_PATH } from "./lib/targets.js";

const db = getDatabase();
const daysSince = (d: string) => Math.floor((Date.now() - new Date(d + "T00:00:00Z").getTime()) / 86400000);

function shape(p: any) {
  const age = p.newest ? daysSince(p.newest) : null;
  return {
    id: p.id || null, name: p.name, county: p.county || "", lat: p.lat, lon: p.lon,
    max: p.max, count: p.count, newest: p.newest, quiet: !!p.quiet,
    ageDays: age, daysLeft: age === null ? null : 365 - age,
    homeAgeYears: p.homeAgeYears || null, streets: (p.streets || []).slice(0, 8).map((s: any) => s.name || s),
    status: p.status || null,
  };
}

export default async () => {
  try {
    const [arow] = await db.sql`SELECT data FROM desk_docs WHERE path = 'areas/current'`;
    const open = ((arow && arow.data && arow.data.areas) || []).filter((a: any) => a.status !== "done" && a.hail)
      .map((a: any) => shape({ ...a, ...a.hail }));
    let source = "areas", list = open;
    if (!list.length) {
      let [trow] = await db.sql`SELECT data FROM desk_docs WHERE path = ${TARGETS_PATH}`;
      let doc = trow && trow.data;
      if (!doc) { doc = await buildTargets(); await saveTargets(db, doc); }
      list = (doc.targets || []).slice(0, 8).map(shape);
      source = "targets";
    }
    list = list.filter((x: any) => x.daysLeft === null || x.daysLeft > -35);
    return Response.json({ source, asOf: new Date().toISOString().slice(0, 10), places: list }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: any) {
    console.error("send-list error:", err.message);
    return Response.json({ error: "Could not load the list. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/send-list" };
