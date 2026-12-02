import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { syncAll } from "@/lib/dhulagori/sync";

export const maxDuration = 300;

/** Scheduled pull from the data server. Caller sends "Authorization: Bearer <JOB_SECRET>". */
export async function POST(req: Request) {
  const secret = process.env.JOB_SECRET;
  const got = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (!secret || got.length !== Buffer.byteLength(secret) || !timingSafeEqual(got, Buffer.from(secret))) return new Response("Unauthorized", { status: 401 });
  const result = await syncAll(db).finally(changedOutside);
  return Response.json(result, { status: result.every((r) => r.ok) ? 200 : 502 });
}
