import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { syncMasterSheets } from "@/lib/master/sync";

// Scheduled copy of the master tables (CONT EX 2 tabs of the Power BI Master Data sheet, lib/master/tabs.ts), called on
// an interval by the outside scheduler (e.g. n8n): POST with Authorization: Bearer JOB_SECRET. Read-only towards the sheet.
export const maxDuration = 300;

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Bearer JOB_SECRET, compared in constant time. No secret set = the job is closed. */
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export function GET(req: Request) {
  return authorized(req) ? Response.json({ ok: true, auth: "ok" }) : Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const tabs = await syncMasterSheets(db);
    return Response.json({ ok: tabs.every((t) => t.ok), tabs }, { status: tabs.every((t) => t.ok) ? 200 : 207 });
  } catch (e) {
    // The sheet could not be read at all: every tab keeps its last good copy.
    console.error("[master-sheets]", e);
    return Response.json({ ok: false, error: "Could not read the master sheet" }, { status: 502 });
  }
}
