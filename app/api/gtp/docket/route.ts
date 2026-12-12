import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

// GET /api/gtp/docket?docket=ENQ-22389-25-26 (laser-tender app/api/gtp/docket/route.ts)
// For the Laser GTP tool (AUTO GTP): the attachments of the enquiry mails linked to one docket. Read-only.
// Only Laser mails (and mails with no group-company address on them): other group companies' mail is never returned.
// The files themselves are in Google Drive and are served by the Match Emails portal, so each file names that portal's route (`app: "EMAILS"`).

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Bearer JOB_SECRET, compared in constant time, as app/api/jobs/* (laser-tender used its WORKER_API_KEY). No secret set = closed. */
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

const split = (s: string | null) => (s ?? "").split(",").map((v) => v.trim()).filter(Boolean);

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const docket = (new URL(request.url).searchParams.get("docket") ?? "").trim();
  if (!/^[A-Za-z0-9/_ -]{3,60}$/.test(docket)) return Response.json({ error: "Invalid docket" }, { status: 400 });

  try {
    const rows = await db.$queryRaw<{ thread_id: string; subject: string | null; attach_names: string | null; attach_links: string | null }[]>`
      SELECT thread_id, subject, attach_names, attach_links FROM enquiry_mail
      WHERE replace(docket_no, ' ', '') = replace(${docket}, ' ', '')
        AND (company IS NULL OR company IN ('Laser', 'Outsider'))
      ORDER BY mail_date ASC NULLS LAST LIMIT 100`;
    const files = rows.flatMap((row) => {
      const names = split(row.attach_names);
      return split(row.attach_links).flatMap((link, i) => {
        const id = (link.match(/\/d\/([A-Za-z0-9_-]{10,})/) ?? link.match(/[?&]id=([A-Za-z0-9_-]{10,})/))?.[1];
        return id ? [{ name: names[i] ?? `attachment-${i + 1}`, path: `/api/drive-file/${id}`, app: "EMAILS", thread_id: row.thread_id, subject: row.subject }] : [];
      });
    });
    return Response.json({ docket, mails: rows.length, files });
  } catch (err) {
    console.error("[GtpDocket] DB lookup failed:", err);
    return Response.json({ error: "Database lookup failed" }, { status: 500 });
  }
}
