// Clock in / clock out with GPS, unpaid breaks and job site.
//   GET  /api/time?repId=&pin=            -> rep's own status
//   POST /api/time {action:"in"|"out"|"break_start"|"break_end", repId, pin, lat?, lon?, jobSite?}
//   GET  /api/time?view=manager&week=YYYY-MM-DD   -> who's in now + weekly totals
//   GET  /api/time?view=csv&week=YYYY-MM-DD       -> CSV download
//   POST /api/time {action:"add"|"edit"|"delete", ...}  (manager; times are Denver local "YYYY-MM-DDTHH:mm")
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { addDays, mondayStr } from "./lib/coach.js";

const db = getDatabase();
const TZ = "America/Denver";

// Denver wall-clock "YYYY-MM-DDTHH:mm" -> ISO instant.
function denverToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || "");
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t));
    const g = (k: string) => Number(parts.find((p) => p.type === k)!.value);
    const shown = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
    t += Date.UTC(y, mo - 1, d, h, mi) - shown;
  }
  return new Date(t).toISOString();
}

function netMinutes(e: any, now = Date.now()) {
  const start = new Date(e.clock_in).getTime();
  const end = e.clock_out ? new Date(e.clock_out).getTime() : now;
  let br = e.break_minutes || 0;
  if (e.break_started_at && !e.clock_out) br += Math.max(0, (now - new Date(e.break_started_at).getTime()) / 60000);
  return Math.max(0, Math.round((end - start) / 60000 - br));
}

async function verify(repId: number, pin: string) {
  const [r] = await db.sql`SELECT id, name, pin, assigned_address FROM reps WHERE id = ${repId} AND active = TRUE`;
  return r && String(r.pin) === String(pin) ? r : null;
}

async function repState(repId: number) {
  const [open] = await db.sql`SELECT * FROM time_entries WHERE rep_id = ${repId} AND clock_out IS NULL`;
  const recent = await db.sql`SELECT * FROM time_entries WHERE rep_id = ${repId} AND clock_in > NOW() - INTERVAL '10 days' ORDER BY clock_in DESC`;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const wk = mondayStr(new Date());
  let todayMin = 0, weekMin = 0;
  for (const e of recent) {
    const day = new Date(e.clock_in).toLocaleDateString("en-CA", { timeZone: TZ });
    const m = netMinutes(e);
    if (day === today) todayMin += m;
    if (mondayStr(new Date(e.clock_in)) === wk) weekMin += m;
  }
  return {
    open: open ? { id: open.id, since: open.clock_in, onBreak: !!open.break_started_at, jobSite: open.job_site } : null,
    todayMinutes: todayMin, weekMinutes: weekMin,
  };
}

async function weekData(week: string) {
  const from = new Date(addDays(week, -1) + "T00:00:00Z").toISOString();
  const to = new Date(addDays(week, 9) + "T00:00:00Z").toISOString();
  const rows = await db.sql`
    SELECT t.*, r.name FROM time_entries t JOIN reps r ON r.id = t.rep_id
    WHERE t.clock_in >= ${from} AND t.clock_in < ${to} ORDER BY t.clock_in ASC`;
  const entries = rows.filter((e: any) => mondayStr(new Date(e.clock_in)) === week);
  return entries.map((e: any) => ({ ...e, minutes: netMinutes(e) }));
}

const hrs = (m: number) => (m / 60).toFixed(2);

export default async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const view = url.searchParams.get("view");
      if (!view) {
        const repId = Number(url.searchParams.get("repId"));
        if (!(await verify(repId, url.searchParams.get("pin") || ""))) return Response.json({ error: "invalid rep id or pin" }, { status: 401 });
        return Response.json(await repState(repId));
      }
      const week = url.searchParams.get("week") || mondayStr(new Date());
      const entries = await weekData(week);
      if (view === "csv") {
        const q = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;
        const fmt = (d: any) => (d ? new Date(d).toLocaleString("en-US", { timeZone: TZ }) : "");
        const lines = ["Rep,Clock in,Clock out,Break (min),Hours,Job site,Edited"].concat(
          entries.map((e: any) => [q(e.name), q(fmt(e.clock_in)), q(fmt(e.clock_out)), e.break_minutes, hrs(e.minutes), q(e.job_site), e.edited_by_manager ? "yes" : ""].join(",")));
        return new Response(lines.join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="hours-${week}.csv"` } });
      }
      const reps = await db.sql`SELECT id, name FROM reps WHERE active = TRUE ORDER BY name`;
      const openNow = await db.sql`SELECT t.*, r.name FROM time_entries t JOIN reps r ON r.id = t.rep_id WHERE t.clock_out IS NULL ORDER BY t.clock_in`;
      return Response.json({
        week, thisWeek: mondayStr(new Date()),
        clockedIn: openNow.map((e: any) => ({ id: e.id, repId: e.rep_id, name: e.name, since: e.clock_in, onBreak: !!e.break_started_at, jobSite: e.job_site, lat: e.in_lat, lon: e.in_lon, minutes: netMinutes(e) })),
        reps: reps.map((r: any) => {
          const mine = entries.filter((e: any) => e.rep_id === r.id);
          return { id: r.id, name: r.name, minutes: mine.reduce((a: number, e: any) => a + e.minutes, 0), entries: mine.map((e: any) => ({ id: e.id, clock_in: e.clock_in, clock_out: e.clock_out, break_minutes: e.break_minutes, job_site: e.job_site, minutes: e.minutes, edited: e.edited_by_manager, lat: e.in_lat, lon: e.in_lon })) };
        }),
      });
    }

    if (req.method !== "POST") return new Response("Not found", { status: 404 });
    const b = await req.json();
    const now = new Date().toISOString();

    if (["in", "out", "break_start", "break_end"].includes(b.action)) {
      const repId = Number(b.repId);
      const rep = await verify(repId, b.pin || "");
      if (!rep) return Response.json({ error: "invalid rep id or pin" }, { status: 401 });
      const lat = typeof b.lat === "number" ? b.lat : null, lon = typeof b.lon === "number" ? b.lon : null;
      const [open] = await db.sql`SELECT * FROM time_entries WHERE rep_id = ${repId} AND clock_out IS NULL`;
      if (b.action === "in") {
        if (open) return Response.json({ error: "Already clocked in" }, { status: 409 });
        const site = String(b.jobSite || rep.assigned_address || "").slice(0, 200) || null;
        await db.sql`INSERT INTO time_entries (rep_id, clock_in, in_lat, in_lon, job_site) VALUES (${repId}, ${now}, ${lat}, ${lon}, ${site})`;
        await db.sql`INSERT INTO rep_activity_log (rep_id, event_type, event_value) VALUES (${repId}, 'clock_in', ${site})`;
      } else {
        if (!open) return Response.json({ error: "Not clocked in" }, { status: 409 });
        if (b.action === "break_start") {
          if (open.break_started_at) return Response.json({ error: "Already on break" }, { status: 409 });
          await db.sql`UPDATE time_entries SET break_started_at = ${now} WHERE id = ${open.id}`;
        } else {
          let add = 0;
          if (open.break_started_at) add = Math.round((Date.now() - new Date(open.break_started_at).getTime()) / 60000);
          if (b.action === "break_end") {
            if (!open.break_started_at) return Response.json({ error: "Not on break" }, { status: 409 });
            await db.sql`UPDATE time_entries SET break_minutes = break_minutes + ${add}, break_started_at = NULL WHERE id = ${open.id}`;
          } else {
            await db.sql`UPDATE time_entries SET clock_out = ${now}, out_lat = ${lat}, out_lon = ${lon}, break_minutes = break_minutes + ${add}, break_started_at = NULL WHERE id = ${open.id}`;
            await db.sql`INSERT INTO rep_activity_log (rep_id, event_type, event_value) VALUES (${repId}, 'clock_out', NULL)`;
          }
        }
      }
      return Response.json(await repState(repId));
    }

    // Manager fixes
    if (b.action === "add") {
      const ci = denverToIso(b.clockIn), co = denverToIso(b.clockOut);
      if (!b.repId || !ci || !co || new Date(co) <= new Date(ci)) return Response.json({ error: "Need a rep, a start time, and an end time after it" }, { status: 400 });
      await db.sql`INSERT INTO time_entries (rep_id, clock_in, clock_out, break_minutes, job_site, edited_by_manager) VALUES (${Number(b.repId)}, ${ci}, ${co}, ${Number(b.breakMinutes) || 0}, ${b.jobSite || null}, TRUE)`;
      return Response.json({ ok: true });
    }
    if (b.action === "edit") {
      const ci = denverToIso(b.clockIn), co = b.clockOut ? denverToIso(b.clockOut) : null;
      if (!b.id || !ci || (b.clockOut && !co) || (co && new Date(co) <= new Date(ci))) return Response.json({ error: "Check the times" }, { status: 400 });
      await db.sql`UPDATE time_entries SET clock_in = ${ci}, clock_out = ${co}, break_minutes = ${Number(b.breakMinutes) || 0}, break_started_at = NULL, job_site = ${b.jobSite || null}, edited_by_manager = TRUE WHERE id = ${Number(b.id)}`;
      return Response.json({ ok: true });
    }
    if (b.action === "delete") {
      await db.sql`DELETE FROM time_entries WHERE id = ${Number(b.id)}`;
      return Response.json({ ok: true });
    }
    return Response.json({ error: "unknown action" }, { status: 400 });
  } catch (err: any) {
    console.error("timeclock error:", err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config: Config = { path: "/api/time" };
