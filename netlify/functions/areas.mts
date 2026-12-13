// Work areas for the team, built from the weekly hail list. Managers only.
//   GET    /api/areas                       -> areas with door counts and percent done
//   POST   /api/areas {action:"add"}        -> add this week's top places as new areas (skips places already tracked)
//   POST   /api/areas {action:"scout", id}  -> street list, home count and home age for the area
//   POST   /api/areas {action:"commercial", id} -> large commercial buildings nearby
//   PATCH  /api/areas {id, status?, estDoors?, radiusMi?, manual?:{doors,appts,signed,replaced}, note?}
//   DELETE /api/areas?id=
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { isManager, locked } from "./lib/auth.js";
import { buildTargets, saveTargets, TARGETS_PATH } from "./lib/targets.js";
import { commercialNear, doorStats, progress, scoutArea, slugify } from "./lib/areas.js";

const db = getDatabase();
const PATH = "areas/current";
const STATUSES = ["new", "working", "done"];

async function load(): Promise<any[]> {
  const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${PATH}`;
  return (row && row.data && row.data.areas) || [];
}
async function save(areas: any[]) {
  const s = JSON.stringify({ areas });
  await db.sql`INSERT INTO desk_docs (path, data, updated_at) VALUES (${PATH}, ${s}::jsonb, NOW())
    ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
}
const whole = (v: any, max = 100000) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };

async function withProgress(areas: any[]) {
  let doors: any[] = [];
  const open = areas;
  if (open.length) {
    const since = open.map((a) => a.createdAt).sort()[0];
    doors = await db.sql`SELECT lat, lon, status, created_at FROM doors WHERE created_at >= ${since} LIMIT 20000`;
  }
  return areas.map((a) => { const auto = doorStats(a, doors); return { ...a, auto, progress: progress(a, auto) }; });
}

export default async (req: Request) => {
  if (!isManager(req)) return locked();
  try {
    const url = new URL(req.url);
    if (req.method === "GET") return Response.json({ areas: await withProgress(await load()) });

    if (req.method === "DELETE") {
      const id = url.searchParams.get("id");
      await save((await load()).filter((a) => a.id !== id));
      return Response.json({ ok: true });
    }

    const b = await req.json();
    const areas = await load();

    if (req.method === "POST" && b.action === "add") {
      const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${TARGETS_PATH}`;
      let doc = row && row.data;
      if (!doc || !(doc.targets || []).some((t: any) => t.reports)) { doc = await buildTargets(); await saveTargets(db, doc); }
      const have = new Set(areas.map((a) => a.id));
      let added = 0;
      for (const t of doc.targets || []) {
        const id = slugify(`${t.name}-${t.county || ""}`);
        if (!id || have.has(id) || added >= 8) continue;
        have.add(id); added++;
        areas.push({
          id, name: t.name, county: t.county || "", lat: t.lat, lon: t.lon, radiusMi: 0.5,
          createdAt: new Date().toISOString(), status: "new",
          hail: { max: t.max, count: t.count, newest: t.newest, quiet: !!t.quiet, reports: t.reports || [] },
          streets: [], estDoors: null, homeYear: null, homeAgeYears: null, manual: { doors: 0, appts: 0, signed: 0, replaced: 0 }, note: "",
        });
      }
      await save(areas);
      return Response.json({ added, areas: await withProgress(areas) });
    }

    const a = areas.find((x) => x.id === b.id);
    if (!a) return Response.json({ error: "Area not found." }, { status: 404 });

    if (req.method === "POST" && b.action === "scout") {
      const s = await scoutArea(a.lat, a.lon, a.radiusMi || 0.5);
      a.streets = s.streets; a.homeYear = s.homeYear; a.homeAgeYears = s.homeAgeYears; a.scoutNotes = s.notes; a.scoutedAt = new Date().toISOString();
      if (s.estDoors && !a.estDoorsEdited) a.estDoors = s.estDoors;
      await save(areas);
      return Response.json({ ok: true, area: (await withProgress([a]))[0] });
    }
    if (req.method === "POST" && b.action === "commercial") {
      try { a.commercial = await commercialNear(a.lat, a.lon, 1.5); a.commercialAt = new Date().toISOString(); a.commercialError = ""; }
      catch (e: any) { a.commercialError = "The map service did not answer. Try again in a minute."; }
      await save(areas);
      return Response.json({ ok: true, area: (await withProgress([a]))[0] });
    }
    if (req.method === "PATCH") {
      if (b.status !== undefined) {
        if (!STATUSES.includes(b.status)) return Response.json({ error: "Bad status." }, { status: 400 });
        a.status = b.status; a.doneAt = b.status === "done" ? new Date().toISOString() : null;
      }
      if (b.estDoors !== undefined) { const n = whole(b.estDoors); if (n === null) return Response.json({ error: "Estimated doors must be a whole number." }, { status: 400 }); a.estDoors = n || null; a.estDoorsEdited = true; }
      if (b.radiusMi !== undefined) { const n = Number(b.radiusMi); if (!(n >= 0.1 && n <= 3)) return Response.json({ error: "Radius must be between 0.1 and 3 miles." }, { status: 400 }); a.radiusMi = n; }
      if (b.manual) {
        a.manual = a.manual || {};
        for (const k of ["doors", "appts", "signed", "replaced"]) if (b.manual[k] !== undefined) { const n = whole(b.manual[k], 99999); if (n === null) return Response.json({ error: "Counts must be whole numbers." }, { status: 400 }); a.manual[k] = n; }
      }
      if (b.note !== undefined) a.note = String(b.note).slice(0, 500);
      await save(areas);
      return Response.json({ ok: true, area: (await withProgress([a]))[0] });
    }
    return new Response("Not found", { status: 404 });
  } catch (err: any) {
    console.error("areas error:", err.message);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/areas" };
