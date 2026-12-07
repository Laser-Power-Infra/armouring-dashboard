import { createHash, timingSafeEqual } from "node:crypto";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { syncMcMails } from "@/lib/mail/mc-sync";
import { syncOrderMails } from "@/lib/mail/sync";

// Scheduled read of the order mailbox (phase 1b: order copies; also MC request / approval / MC-no. mails), e.g. every 30 minutes from n8n. Kharagpur only: the mailbox is
// Kharagpur's and Dhulagori has no orders from a sync. Read-only towards Gmail.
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
    const r = await syncOrderMails(db);
    // MC request / approval / MC-no. mails from the same mailbox (no AI).
    const mc = await syncMcMails(db).catch((e: Error) => ({ listed: 0, read: 0, mcMails: 0, failed: 1, problem: e.message }));
    changedOutside();
    return Response.json({ ok: !r.problem && !mc.problem, ...r, mcMails: mc }, { status: (r.problem && !r.read) || (mc.problem && !mc.read) ? 502 : 200 });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
