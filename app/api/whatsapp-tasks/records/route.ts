import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { unauthorized, jobAuthorized } from "@/lib/tender/sync/job-auth";
import { createRecord } from "@/lib/whatsapp-tasks/engine";

// Records for the other tasks (UIC costing drafts, the industry-update draft, HR items ...), with Authorization: Bearer JOB_SECRET.
//   POST /api/whatsapp-tasks/records  { type, subject, body, sourceKey?, phone? }  makes ONE queued record with its own number; the next run of
//        /api/jobs/whatsapp-tasks sends it as its own message. Same type + sourceKey while one is open returns that one (created: false).
//        phone: defaults to Puja's number; another number (for example a colleague's) is allowed, and only that number can answer it.
//   GET  /api/whatsapp-tasks/records?type=&status=&limit=  the records with Puja's reply, for the task that acts on the reply.
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (k: string) => (typeof b?.[k] === "string" ? (b[k] as string) : undefined);
  const type = text("type"), subject = text("subject"), body = text("body");
  if (!type || !subject || !body) return Response.json({ ok: false, error: "type, subject and body are required" }, { status: 400 });
  try {
    const r = await createRecord(prismaDb(db), { type, subject, body, sourceKey: text("sourceKey") ?? null, phone: text("phone") });
    changedOutside();
    return Response.json({ ok: true, created: r.created, number: r.record.label, status: r.record.status });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const q = new URL(req.url).searchParams;
  const limit = Math.min(200, Math.max(1, Number(q.get("limit")) || 50));
  const { rows } = await prismaDb(db).query(
    `SELECT label AS number, type, subject, status, to_char(sent_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS "sentAt", reply_text AS reply,
            to_char(replied_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS "repliedAt", source_key AS "sourceKey"
       FROM wa_followup WHERE ($1::text IS NULL OR type = $1) AND ($2::text IS NULL OR status = $2) ORDER BY no DESC LIMIT $3`,
    [q.get("type"), q.get("status"), limit]);
  return Response.json({ ok: true, records: rows });
}
