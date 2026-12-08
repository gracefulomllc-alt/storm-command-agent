// Coaching-style quiz results.
//   POST /api/quiz {name, scores:{direct,teach,coach,challenge,support} (ten answers in total),
//                   traits:{resilience,accountability,competition,optimism,numbers,integrity} (each 2-8)}
//   GET  /api/quiz -> {people:[{name, history:[{date, scores, primary, secondary}]}]}
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { isManager, locked } from "./lib/auth.js";

const db = getDatabase();
const MODES = ["direct", "teach", "coach", "challenge", "support"];
const TRAITS = ["resilience", "accountability", "competition", "optimism", "numbers", "integrity"];

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export default async (req: Request) => {
  try {
    if (req.method === "POST") {
      const b = await req.json();
      const name = String(b.name || "").trim().slice(0, 60);
      const slug = slugOf(name);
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
      }
      const ranked = MODES.slice().sort((a, b2) => scores[b2] - scores[a]);
      const entry = { date: today(), scores, primary: ranked[0], secondary: scores[ranked[1]] > 0 ? ranked[1] : null, ...(traits ? { traits } : {}) };
      const path = `quiz/${slug}`;
      const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${path}`;
      const history: any[] = (row && row.data && row.data.history) || [];
      history.push(entry);
      const doc = JSON.stringify({ name, history: history.slice(-10) });
      await db.sql`
        INSERT INTO desk_docs (path, data, updated_at) VALUES (${path}, ${doc}::jsonb, NOW())
        ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
      return Response.json({ ok: true, primary: entry.primary, secondary: entry.secondary });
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
