// Anonymous monthly team survey.
//   POST /api/survey {recommend: 1-10, expectations: 1-5, support: 1-5}  -> stores one answer, no name, no timestamp
//   GET  /api/survey?month=YYYY-MM -> {n, avg...} averages only, and only once 5 or more people answered
// Raw answers are never returned, so a small team cannot be traced back to one person.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { isManager, locked } from "./lib/auth.js";

const db = getDatabase();
const MIN_SHOWN = 5;

function monthNow() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }).slice(0, 7);
}
const inRange = (v: any, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;

export default async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "POST") {
      const b = await req.json();
      if (!inRange(b.recommend, 1, 10) || !inRange(b.expectations, 1, 5) || !inRange(b.support, 1, 5)) {
        return Response.json({ error: "Answer all three questions." }, { status: 400 });
      }
      const path = `survey/${monthNow()}`;
      const one = JSON.stringify({ responses: [{ r: b.recommend, e: b.expectations, s: b.support }] });
      await db.sql`
        INSERT INTO desk_docs (path, data, updated_at)
        VALUES (${path}, ${one}::jsonb, NOW())
        ON CONFLICT (path) DO UPDATE SET
          data = jsonb_build_object('responses', COALESCE(desk_docs.data->'responses', '[]'::jsonb) || (EXCLUDED.data->'responses')),
          updated_at = NOW()
      `;
      return Response.json({ ok: true });
    }
    if (req.method === "GET") {
      if (!isManager(req)) return locked();
      const month = url.searchParams.get("month") || monthNow();
      if (!/^\d{4}-\d{2}$/.test(month)) return Response.json({ error: "bad month" }, { status: 400 });
      const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${"survey/" + month}`;
      const list: any[] = (row && row.data && row.data.responses) || [];
      if (list.length < MIN_SHOWN) return Response.json({ month, n: list.length, hidden: true, minShown: MIN_SHOWN });
      const avg = (k: string) => Math.round((list.reduce((a, x) => a + (x[k] || 0), 0) / list.length) * 10) / 10;
      return Response.json({ month, n: list.length, recommend: avg("r"), expectations: avg("e"), support: avg("s") });
    }
    return new Response("Method not allowed", { status: 405 });
  } catch (err: any) {
    console.error("survey function error:", err.message);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/survey" };
