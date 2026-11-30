import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { syncSources } from "@/lib/cards/load";

// Scheduled sync (documentation.md §8): syncs the source sheets and SFG into the database. Data only: card versions are
// made only on request (cards page button or the MCP tool generate_cards), so the scheduler can call this as often as it likes.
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
    const r = await syncSources(db).finally(changedOutside);
    // Old SFG data is stored and reported, not failed on: it only stops a card version until SFG is fresh again.
    return Response.json({ ok: true, results: [{ source: "sources", status: "synced", pulledAt: r.pulledAt, warning: r.problem, error: null }] });
  } catch (e) {
    // Sheets not readable, SFG not readable: non-2xx so the scheduler retries and alerts.
    return Response.json({ ok: false, results: [{ source: "sources", status: "failed", error: (e as Error).message }] }, { status: 500 });
  }
}
