// GET /api/weekly-targets            -> the saved list (rebuilt if older than 7 days or missing)
// GET /api/weekly-targets?refresh=1  -> rebuild now (also loads more cached days if the last run was partial)
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { buildTargets, saveTargets, TARGETS_PATH } from "./lib/targets.js";
import { isManager, locked } from "./lib/auth.js";

const db = getDatabase();

export default async (req: Request) => {
  if (!isManager(req)) return locked();
  try {
    const url = new URL(req.url);
    const [row] = await db.sql`SELECT data FROM desk_docs WHERE path = ${TARGETS_PATH}`;
    const stale = !row || !row.data || Date.now() - new Date(row.data.builtAt).getTime() > 7 * 86400000;
    if (url.searchParams.get("refresh") || stale) {
      const doc = await buildTargets();
      await saveTargets(db, doc);
      return Response.json(doc);
    }
    return Response.json(row.data);
  } catch (err: any) {
    console.error("weekly-targets error:", err.message);
    return Response.json({ error: "Could not build the list. Try again." }, { status: 500 });
  }
};

export const config: Config = { path: "/api/weekly-targets" };
