// Shared manager login. One password in the MANAGER_PASSWORD environment variable.
// /api/login swaps the password for a signed token that lasts 30 days; protected endpoints check the token.
import { createHmac, timingSafeEqual } from "node:crypto";

const DAYS = 30;
const secret = () => "gk-manager|" + (process.env.MANAGER_PASSWORD || "");
const sign = (exp) => createHmac("sha256", secret()).update(String(exp)).digest("hex");

export function passwordOk(p) {
  const real = process.env.MANAGER_PASSWORD || "";
  if (!real || typeof p !== "string") return false;
  const a = Buffer.from(createHmac("sha256", "cmp").update(p).digest());
  const b = Buffer.from(createHmac("sha256", "cmp").update(real).digest());
  return timingSafeEqual(a, b);
}

export function makeToken() {
  const exp = Date.now() + DAYS * 86400000;
  return exp + "." + sign(exp);
}

export function isManager(req) {
  if (!process.env.MANAGER_PASSWORD) return false; // not set up: stay locked
  const h = req.headers.get("authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [exp, sig] = t.split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  const good = sign(exp);
  if (sig.length !== good.length) return false;
  return timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}

export const locked = () => Response.json({ error: "Manager login required." }, { status: 401 });
