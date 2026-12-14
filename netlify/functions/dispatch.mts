// Dispatch log: where each crew was sent and how it went.
//   GET    /api/dispatch                 -> entries (newest first) and totals. Open to the team.
//   POST   /api/dispatch {place,...}     -> log a send. Managers only.
//   PATCH  /api/dispatch {id,result:{doors,convos,appts,signed,note,by}} -> add results. Open to the team.
//   PATCH  /api/dispatch {id,crew?,sentOn?,note?}                        -> edit the send. Managers only.
//   DELETE /api/dispatch?id=             -> remove an entry. Managers only.
// No homeowner data is stored; only place names, crew names and counts.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { randomUUID } from "node:crypto";
import { isManager, locked } from "./lib/auth.js";
import { milesFromLoveland } from "./lib/loveland.js";

const db = getDatabase();
const PATH = "dispatch/log";
const MAX = 500;
const str = (v: any, n: number) => String(v == null ? "" : v).trim().slice(0, n);
const whole = (v: any) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 99999 ? n : null; };
const day = (v: any) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null);
const num = (v: any) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

async function load(): Promise<any[]> {
  const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${PATH}`;
  return (row && row.data && row.data.entries) || [];
}
async function save(entries: any[]) {
  const s = JSON.stringify({ entries: entries.slice(0, MAX) });
  await db.sql`INSERT INTO desk_docs (path, data, updated_at) VALUES (${PATH}, ${s}::jsonb, NOW())
    ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
}
function totals(entries: any[]) {
  const t = { sends: entries.length, reported: 0, doors: 0, convos: 0, appts: 0, signed: 0 };
  for (const e of entries) if (e.result) { t.reported++; t.doors += e.result.doors; t.convos += e.result.convos; t.appts += e.result.appts; t.signed += e.result.signed; }
  return t;
}
const bad = (msg: string) => Response.json({ error: msg }, { status: 400 });

export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    if (req.method === "GET") {
      const entries = await load();
      return Response.json({ entries, totals: totals(entries) }, { headers: { "Cache-Control": "no-store" } });
    }
    const manager = isManager(req);
    const entries = await load();

    if (req.method === "POST") {
      if (!manager) return locked();
      const b = await req.json();
      const place = str(b.place, 120);
      if (!place) return bad("Enter the place you are sending the crew to.");
      const sentOn = b.sentOn ? day(b.sentOn) : new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
      if (!sentOn) return bad("Use a real date.");
      const lat = num(b.lat), lon = num(b.lon);
      const hail = b.hail && typeof b.hail === "object" ? { max: num(b.hail.max), count: num(b.hail.count), newest: day(b.hail.newest) } : null;
      const e = {
        id: randomUUID(), place, county: str(b.county, 60), lat, lon,
        miles: lat !== null && lon !== null ? milesFromLoveland(lat, lon) : null,
        hail, crew: str(b.crew, 120), sentOn, note: str(b.note, 500),
        createdAt: new Date().toISOString(), result: null,
      };
      await save([e, ...entries]);
      return Response.json({ ok: true, entry: e });
    }

    if (req.method === "PATCH") {
      const b = await req.json();
      const e = entries.find((x: any) => x.id === b.id);
      if (!e) return Response.json({ error: "Entry not found." }, { status: 404 });
      if (b.result) {
        const r: any = {};
        for (const k of ["doors", "convos", "appts", "signed"]) {
          const n = whole(b.result[k] === "" || b.result[k] == null ? 0 : b.result[k]);
          if (n === null) return bad("Counts must be whole numbers, 0 or more.");
          r[k] = n;
        }
        if (r.convos > r.doors && r.doors > 0) return bad("Conversations cannot be more than doors knocked.");
        if (r.appts > r.convos && r.convos > 0) return bad("Appointments cannot be more than conversations.");
        e.result = { ...r, note: str(b.result.note, 500), by: str(b.result.by, 60), at: new Date().toISOString() };
      }
      if (b.crew !== undefined || b.sentOn !== undefined || b.note !== undefined) {
        if (!manager) return locked();
        if (b.crew !== undefined) e.crew = str(b.crew, 120);
        if (b.note !== undefined) e.note = str(b.note, 500);
        if (b.sentOn !== undefined) { const d = day(b.sentOn); if (!d) return bad("Use a real date."); e.sentOn = d; }
      }
      await save(entries);
      return Response.json({ ok: true, entry: e });
    }

    if (req.method === "DELETE") {
      if (!manager) return locked();
      await save(entries.filter((x: any) => x.id !== url.searchParams.get("id")));
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Not supported." }, { status: 405 });
  } catch (err: any) {
    console.error("dispatch error:", err.message);
    return Response.json({ error: "Could not save. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/dispatch" };
