// Hail alert zones. GET list, POST {name, lat, lon, radiusMi, minHail}, PATCH {id, active?}, DELETE ?id=
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();

export default async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "GET") return Response.json(await db.sql`SELECT * FROM alert_zones ORDER BY created_at`);
    if (req.method === "DELETE") {
      await db.sql`DELETE FROM alert_zones WHERE id = ${Number(url.searchParams.get("id"))}`;
      return Response.json({ ok: true });
    }
    const b = await req.json();
    if (req.method === "POST") {
      if (!b.name || typeof b.lat !== "number" || typeof b.lon !== "number") return Response.json({ error: "Need a name and a spot on the map" }, { status: 400 });
      const [z] = await db.sql`INSERT INTO alert_zones (name, lat, lon, radius_mi, min_hail) VALUES (${b.name}, ${b.lat}, ${b.lon}, ${Math.min(60, Math.max(1, Number(b.radiusMi) || 10))}, ${Number(b.minHail) || 1}) RETURNING *`;
      return Response.json(z, { status: 201 });
    }
    if (req.method === "PATCH") {
      const [z] = await db.sql`UPDATE alert_zones SET active = ${!!b.active} WHERE id = ${Number(b.id)} RETURNING *`;
      return Response.json(z);
    }
    return new Response("Not found", { status: 404 });
  } catch (err: any) {
    console.error("zones error:", err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config: Config = { path: "/api/zones" };
