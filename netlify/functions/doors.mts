// Door pins. Reps drop them with their PIN; the manager can edit anything.
//   GET    /api/doors?day=today|all&repId=&status=
//   POST   /api/doors {repId?, pin?, lat, lon, address?, status, name?, phone?, note?, followUp?}
//   PATCH  /api/doors {id, pin?, status?, name?, phone?, note?, followUp?}
//   DELETE /api/doors?id=
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();
const STATUSES = ["not_home", "not_interested", "callback", "interested", "appointment", "sold"];

async function verify(repId: number, pin: string) {
  const [r] = await db.sql`SELECT id, pin FROM reps WHERE id = ${repId} AND active = TRUE`;
  return !!r && String(r.pin) === String(pin);
}

async function logRepEvents(repId: number, status: string, prevStatus: string | null, note: string | null) {
  if (prevStatus === null) {
    await db.sql`UPDATE reps SET doors_knocked = doors_knocked + 1, updated_at = NOW() WHERE id = ${repId}`;
    await db.sql`INSERT INTO rep_activity_log (rep_id, event_type, event_value) VALUES (${repId}, 'door_knocked', ${note})`;
  }
  if (status === "appointment" && prevStatus !== "appointment") {
    await db.sql`UPDATE reps SET appointments_set = appointments_set + 1, updated_at = NOW() WHERE id = ${repId}`;
    await db.sql`INSERT INTO rep_activity_log (rep_id, event_type, event_value) VALUES (${repId}, 'appointment_set', ${note})`;
  }
}

export default async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const day = url.searchParams.get("day") || "today";
      const repId = url.searchParams.get("repId");
      const rows = await db.sql`
        SELECT d.*, r.name AS rep_name FROM doors d LEFT JOIN reps r ON r.id = d.rep_id
        WHERE (${day} = 'all' OR (d.created_at AT TIME ZONE 'America/Denver')::date = (NOW() AT TIME ZONE 'America/Denver')::date)
          AND (${repId}::text IS NULL OR d.rep_id = ${repId ? Number(repId) : null})
        ORDER BY d.created_at ASC LIMIT 3000`;
      return Response.json(rows);
    }
    if (req.method === "DELETE") {
      await db.sql`DELETE FROM doors WHERE id = ${Number(url.searchParams.get("id"))}`;
      return Response.json({ ok: true });
    }
    const b = await req.json();
    if (req.method === "POST") {
      const status = b.status || "not_home";
      if (!STATUSES.includes(status)) return Response.json({ error: "bad status" }, { status: 400 });
      if (typeof b.lat !== "number" || typeof b.lon !== "number") return Response.json({ error: "lat/lon required" }, { status: 400 });
      let repId: number | null = b.repId ? Number(b.repId) : null;
      if (b.pin) {
        if (!repId || !(await verify(repId, b.pin))) return Response.json({ error: "invalid rep id or pin" }, { status: 401 });
      }
      const [d] = await db.sql`
        INSERT INTO doors (rep_id, lat, lon, address, status, name, phone, note, follow_up)
        VALUES (${repId}, ${b.lat}, ${b.lon}, ${b.address || null}, ${status}, ${b.name || null}, ${b.phone || null}, ${b.note || null}, ${b.followUp || null})
        RETURNING *`;
      if (repId) await logRepEvents(repId, status, null, b.note || null);
      return Response.json(d, { status: 201 });
    }
    if (req.method === "PATCH") {
      const [cur] = await db.sql`SELECT * FROM doors WHERE id = ${Number(b.id)}`;
      if (!cur) return Response.json({ error: "not found" }, { status: 404 });
      if (b.pin && (!cur.rep_id || !(await verify(cur.rep_id, b.pin)))) return Response.json({ error: "not your pin" }, { status: 401 });
      const status = b.status ?? cur.status;
      if (!STATUSES.includes(status)) return Response.json({ error: "bad status" }, { status: 400 });
      const [d] = await db.sql`
        UPDATE doors SET status = ${status}, address = ${b.address ?? cur.address}, name = ${b.name ?? cur.name}, phone = ${b.phone ?? cur.phone}, note = ${b.note ?? cur.note},
          follow_up = ${b.followUp === undefined ? cur.follow_up : b.followUp || null}, updated_at = NOW()
        WHERE id = ${cur.id} RETURNING *`;
      if (cur.rep_id) await logRepEvents(cur.rep_id, status, cur.status, b.note ?? cur.note);
      return Response.json(d);
    }
    return new Response("Not found", { status: 404 });
  } catch (err: any) {
    console.error("doors error:", err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config: Config = { path: "/api/doors" };
