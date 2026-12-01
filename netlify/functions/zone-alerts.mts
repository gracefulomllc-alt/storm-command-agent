// Every 15 minutes: check recent hail (NWS reports + live radar cells) against alert zones and email new hits.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { haversineMiles } from "./lib/geo.js";
import { sendEmail } from "./lib/mailer.js";
import { ymd } from "./lib/history.js";
import { fetchLSR, fetchRadarCells } from "./lib/sources.js";

export default async () => {
  const db = getDatabase();
  const zones = await db.sql`SELECT * FROM alert_zones WHERE active = TRUE`;
  if (!zones.length) return;
  const now = new Date();
  const y = new Date(now.getTime() - 86400000);
  const [lsr, radar] = await Promise.all([fetchLSR(ymd(y), ymd(now)), fetchRadarCells()]);
  const cutoff = ymd(y);
  const reports = [...lsr.reports, ...radar.reports].filter((r: any) => r.date >= cutoff);
  const hits: string[] = [];
  for (const z of zones) {
    for (const r of reports) {
      if (r.sizeInches < z.min_hail) continue;
      const mi = haversineMiles(z.lat, z.lon, r.lat, r.lon);
      if (mi > z.radius_mi) continue;
      const key = `${r.source}|${r.date}|${r.lat.toFixed(2)}|${r.lon.toFixed(2)}`;
      const ins = await db.sql`INSERT INTO zone_alerts (zone_id, report_key) VALUES (${z.id}, ${key}) ON CONFLICT DO NOTHING RETURNING zone_id`;
      if (ins.length) hits.push(`<li><b>${z.name}</b>: ${r.sizeInches}" hail ${Math.round(mi)} mi from the center${r.location ? ` near ${r.location}` : ""} (${r.source === "radar" ? "radar estimate" : "reported"})</li>`);
    }
  }
  if (hits.length) {
    const base = Netlify.env.get("URL") || "";
    await sendEmail(`Hail alert: ${hits.length} new in your zones`, `<p>New hail in your alert zones:</p><ul>${hits.join("")}</ul><p><a href="${base}/map.html">Open the map</a></p>`);
  }
};

export const config: Config = { schedule: "*/15 * * * *" };
