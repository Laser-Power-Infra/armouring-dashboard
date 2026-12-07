import { createHash, timingSafeEqual } from "node:crypto";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { relinkAll } from "@/lib/mail/sync";
import { syncSales } from "@/lib/sales/sync";

// Scheduled copy of the sales chain (phase 1c) from the SFG Data API, e.g. hourly from n8n. Kharagpur only, like the
// order mails. Read-only towards the ERP. After a good copy, order-copy mails are matched again, now also by PO no.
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
    const r = await syncSales(db);
    const relinked = r.ok ? await relinkAll(db) : null;
    changedOutside();
    return Response.json({ ...r, mailLinks: relinked }, { status: r.ok ? 200 : 502 });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
