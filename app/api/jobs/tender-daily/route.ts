import { db } from "@/lib/db";
import { runTenderDaily } from "@/lib/tender/sync/daily";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";

// The tender daily job (laser-tender app/api/scheduler/daily-refresh-allocate): Smartsheet refresh, allocation, Google Sheets,
// supply history, logistics, recost. POST with Authorization: Bearer JOB_SECRET; body {"allocate": false} = no allocation,
// {"dryRun": true} = read every source and write nothing. A failed job is HTTP 200 with "success": false (laser's contract).
// Supply history and logistics read LAN-only sources: from Vercel they fail on their own; run npm run sync:tender in the office.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  try {
    return Response.json(await runTenderDaily(db, { allocate: body?.allocate !== false, dryRun: body?.dryRun === true }));
  } catch (err) {
    console.error("[TenderDaily] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
