// Address / ZIP storm lookup. Public so reps can use it on their phones. Public weather and census data only.
//   GET /api/lookup?q=<street address or ZIP>
import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";
import { fetchSPC } from "./lib/sources.js";
import { geocode, lookupPoint } from "./lib/lookup.js";

const TTL_MS = 6 * 3600 * 1000;

export default async (req: Request) => {
  try {
    const q = (new URL(req.url).searchParams.get("q") || "").trim().replace(/\s+/g, " ");
    if (q.length < 3 || q.length > 120) return Response.json({ error: "Type a street address or a 5-digit ZIP code." }, { status: 400 });
    const cache = getStore("lookup-cache");
    const key = createHash("sha1").update(q.toLowerCase()).digest("hex");
    try {
      const c: any = await cache.get(key, { type: "json" });
      if (c && Date.now() - c.at < TTL_MS) return Response.json({ ...c.data, cached: true });
    } catch {}
    const hit = await geocode(q);
    if (!hit) return Response.json({ error: "Could not find that address. Add the city and state, like \"123 Main St, Loveland CO\", or try the ZIP code." }, { status: 404 });
    const store = getStore("storm-history");
    const data = await lookupPoint(hit, { spcFetch: (from: string, to: string) => fetchSPC(from, to, store, 6000) });
    try { await cache.setJSON(key, { at: Date.now(), data }); } catch {}
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err: any) {
    console.error("lookup error:", err.message);
    return Response.json({ error: "The lookup service did not answer. Try again in a minute." }, { status: 502 });
  }
};

export const config: Config = { path: "/api/lookup" };
