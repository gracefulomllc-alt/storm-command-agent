// Scheduled: Mondays 7:00 AM Mountain (14:00 UTC, standard time; 8 AM during daylight time).
// Builds the weekly "where to send the team" list, saves it for the Desk, and emails it.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { buildTargets, emailHtml, saveTargets } from "./lib/targets.js";
import { sendEmail } from "./lib/mailer.js";

const db = getDatabase();

export default async () => {
  const doc = await buildTargets();
  await saveTargets(db, doc);
  const site = Netlify.env.get("URL") || "https://melodious-crisp-b97d83.netlify.app";
  const r = await sendEmail("Good Knight: where to send the team this week", emailHtml(doc, site));
  return new Response(JSON.stringify({ saved: true, email: r }), { status: 200 });
};

export const config: Config = { schedule: "0 14 * * 1" };
