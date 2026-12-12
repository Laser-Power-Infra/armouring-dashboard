import { db } from "@/lib/db";
import { runMailIngest } from "@/lib/tender/mail-ingest";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";

// Enquiry mails every few minutes (laser-tender app/api/scheduler/enquiry-mail-sync): link new mails to enquiries or create
// PENDING ones. POST with Authorization: Bearer JOB_SECRET. A failed run is HTTP 200 with "success": false.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  try {
    const res = await runMailIngest(db);
    return Response.json({ success: res.errors.length === 0, ...res });
  } catch (err) {
    console.error("[MailIngest] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}
