import { connection } from "next/server";

/** Liveness probe (laser-tender app/api/health/route.ts). Answered per request, never prerendered. */
export async function GET() {
  await connection();
  return Response.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
