// Drawn turf areas, optionally assigned to a rep.
//   GET /api/turfs   POST {name, polygon:[[lat,lon]...], repId?, color?}
//   PATCH {id, name?, repId?, color?}   DELETE ?id=
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();

async function syncRep(repId: number | null, name: string) {
  if (repId) await db.sql`UPDATE reps SET assigned_address = ${"Turf: " + name}, updated_at = NOW() WHERE id = ${repId}`;
}

export default async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const rows = await db.sql`SELECT t.*, r.name AS rep_name FROM turfs t LEFT JOIN reps r ON r.id = t.rep_id ORDER BY t.created_at`;
      return Response.json(rows);
    }
    if (req.method === "DELETE") {
      await db.sql`DELETE FROM turfs WHERE id = ${Number(url.searchParams.get("id"))}`;
      return Response.json({ ok: true });
    }
    const b = await req.json();
    if (req.method === "POST") {
      if (!b.name || !Array.isArray(b.polygon) || b.polygon.length < 3) return Response.json({ error: "Need a name and at least 3 points" }, { status: 400 });
      const repId = b.repId ? Number(b.repId) : null;
      const [t] = await db.sql`INSERT INTO turfs (name, polygon, rep_id, color) VALUES (${b.name}, ${JSON.stringify(b.polygon)}::jsonb, ${repId}, ${b.color || "#2563eb"}) RETURNING *`;
      await syncRep(repId, b.name);
      return Response.json(t, { status: 201 });
    }
    if (req.method === "PATCH") {
      const [cur] = await db.sql`SELECT * FROM turfs WHERE id = ${Number(b.id)}`;
      if (!cur) return Response.json({ error: "not found" }, { status: 404 });
      const repId = b.repId === undefined ? cur.rep_id : b.repId ? Number(b.repId) : null;
      const name = b.name ?? cur.name;
      const [t] = await db.sql`UPDATE turfs SET name = ${name}, rep_id = ${repId}, color = ${b.color ?? cur.color} WHERE id = ${cur.id} RETURNING *`;
      await syncRep(repId, name);
      return Response.json(t);
    }
    return new Response("Not found", { status: 404 });
  } catch (err: any) {
    console.error("turfs error:", err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config: Config = { path: "/api/turfs" };
