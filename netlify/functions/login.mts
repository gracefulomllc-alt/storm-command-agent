// POST /api/login {password} -> {token}
import type { Config } from "@netlify/functions";
import { passwordOk, makeToken } from "./lib/auth.js";

export default async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!process.env.MANAGER_PASSWORD) return Response.json({ error: "Manager password is not set up yet." }, { status: 503 });
  let body: any = {};
  try { body = await req.json(); } catch {}
  await new Promise((r) => setTimeout(r, 600)); // slows guessing
  if (!passwordOk(body.password)) return Response.json({ error: "Wrong password." }, { status: 401 });
  return Response.json({ token: makeToken() });
};

export const config: Config = { path: "/api/login" };
