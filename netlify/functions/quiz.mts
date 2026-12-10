// Coaching-style quiz results.
//   POST /api/quiz {name, scores:{direct,teach,coach,challenge,support} (ten answers in total),
//                   traits:{resilience,accountability,competition,optimism,numbers,integrity (+ rapport,selfdrive,coachability)} (each 2-8)}
//   POST /api/quiz {name, culture:{team,workethic,values,pace}} (each 3-12) saves the culture-fit answers on the same profile
//   PATCH /api/quiz {name, outcome:{role,status,startDate,signedJobs}}  (managers only)
//   GET  /api/quiz -> {people:[{name, history:[{date, scores, primary, secondary, traits}], outcome?}]}
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { isManager, locked } from "./lib/auth.js";

const db = getDatabase();
const MODES = ["direct", "teach", "coach", "challenge", "support"];
const TRAITS = ["resilience", "accountability", "competition", "optimism", "numbers", "integrity"];
const TRAITS_NEW = ["rapport", "selfdrive", "coachability"]; // added later; optional so older pages still work
const CULTURE = ["team", "workethic", "values", "pace"];
const ROLES = ["canvasser", "rep"];
const STATUSES = ["candidate", "hired", "left", "not_hired"];

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export default async (req: Request) => {
  try {
    if (req.method === "POST") {
      const b = await req.json();
      const name = String(b.name || "").trim().slice(0, 60);
      const slug = slugOf(name);
      if (b.culture && !b.scores) {
        if (!slug) return Response.json({ error: "Enter your name and answer every question." }, { status: 400 });
        const culture: Record<string, number> = {};
        for (const c of CULTURE) {
          const v = b.culture[c];
          if (!Number.isInteger(v) || v < 3 || v > 12) return Response.json({ error: "Answer every question." }, { status: 400 });
          culture[c] = v;
        }
        const cpath = `quiz/${slug}`;
        const [crow] = await db.sql`SELECT data FROM desk_docs WHERE path = ${cpath}`;
        const base = (crow && crow.data) || { name, history: [] };
        const cdoc = JSON.stringify({ ...base, name: base.name || name, culture: { date: today(), scores: culture } });
        await db.sql`
          INSERT INTO desk_docs (path, data, updated_at) VALUES (${cpath}, ${cdoc}::jsonb, NOW())
          ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
        return Response.json({ ok: true });
      }
      const sc = b.scores || {};
      const scores: Record<string, number> = {};
      let total = 0;
      for (const m of MODES) {
        const v = sc[m];
        if (!Number.isInteger(v) || v < 0 || v > 10) return Response.json({ error: "Answer every question." }, { status: 400 });
        scores[m] = v; total += v;
      }
      if (!slug || total !== 10) return Response.json({ error: "Enter your name and answer every question." }, { status: 400 });
      let traits: Record<string, number> | undefined;
      if (b.traits) {
        traits = {};
        for (const t of TRAITS) {
          const v = b.traits[t];
          if (!Number.isInteger(v) || v < 2 || v > 8) return Response.json({ error: "Answer every question." }, { status: 400 });
          traits[t] = v;
        }
        for (const t of TRAITS_NEW) {
          if (b.traits[t] === undefined) continue;
          const v = b.traits[t];
          if (!Number.isInteger(v) || v < 2 || v > 8) return Response.json({ error: "Answer every question." }, { status: 400 });
          traits[t] = v;
        }
      }
      const ranked = MODES.slice().sort((a, b2) => scores[b2] - scores[a]);
      const entry = { date: today(), scores, primary: ranked[0], secondary: scores[ranked[1]] > 0 ? ranked[1] : null, ...(traits ? { traits } : {}) };
      const path = `quiz/${slug}`;
      const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${path}`;
      const history: any[] = (row && row.data && row.data.history) || [];
      history.push(entry);
      const doc = JSON.stringify({ name, history: history.slice(-10), ...(row && row.data && row.data.outcome ? { outcome: row.data.outcome } : {}), ...(row && row.data && row.data.culture ? { culture: row.data.culture } : {}) });
      await db.sql`
        INSERT INTO desk_docs (path, data, updated_at) VALUES (${path}, ${doc}::jsonb, NOW())
        ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
      return Response.json({ ok: true, primary: entry.primary, secondary: entry.secondary });
    }
    if (req.method === "PATCH") {
      if (!isManager(req)) return locked();
      const b = await req.json();
      const slug = slugOf(String(b.name || ""));
      const o = b.outcome || {};
      if (!slug) return Response.json({ error: "Missing name." }, { status: 400 });
      const outcome: any = {};
      if (o.role !== undefined && o.role !== "") { if (!ROLES.includes(o.role)) return Response.json({ error: "Bad role." }, { status: 400 }); outcome.role = o.role; }
      if (o.status !== undefined && o.status !== "") { if (!STATUSES.includes(o.status)) return Response.json({ error: "Bad status." }, { status: 400 }); outcome.status = o.status; }
      if (o.startDate) { if (!/^\d{4}-\d{2}-\d{2}$/.test(o.startDate)) return Response.json({ error: "Bad start date." }, { status: 400 }); outcome.startDate = o.startDate; }
      if (o.signedJobs !== undefined && o.signedJobs !== "" && o.signedJobs !== null) { const n = Number(o.signedJobs); if (!Number.isInteger(n) || n < 0 || n > 999) return Response.json({ error: "Signed jobs must be a whole number." }, { status: 400 }); outcome.signedJobs = n; }
      const path = `quiz/${slug}`;
      const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${path}`;
      if (!row) return Response.json({ error: "No quiz result for that name." }, { status: 404 });
      const doc = JSON.stringify({ ...row.data, outcome });
      await db.sql`UPDATE desk_docs SET data = ${doc}::jsonb, updated_at = NOW() WHERE path = ${path}`;
      return Response.json({ ok: true });
    }
    if (req.method === "GET") {
      if (!isManager(req)) return locked();
      const rows = await db.sql`SELECT data FROM desk_docs WHERE path LIKE 'quiz/%' ORDER BY path`;
      return Response.json({ people: rows.map((r: any) => r.data) });
    }
    return new Response("Method not allowed", { status: 405 });
  } catch (err: any) {
    console.error("quiz function error:", err.message);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/quiz" };
