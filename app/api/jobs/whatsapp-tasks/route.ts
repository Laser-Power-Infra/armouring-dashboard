import { changedOutside } from "@/lib/cached";
import { switchedOff } from "@/lib/connectors";
import { db } from "@/lib/db";
import { updateField } from "@/lib/tender/enquiry-edit";
import { followupClient, parseInbound, readReplies } from "@/lib/tender/followup";
import { readPersonalQueue, readReplyQueue, withNotifier } from "@/lib/tender/notify";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized as authorized } from "@/lib/tender/sync/job-auth";
import { readPersonal } from "@/lib/tender/whatsapp-log";
import { readInboxReview } from "@/lib/whatsapp-tasks/inbox-gmail";
import { inboxReviewConfig } from "@/lib/whatsapp-tasks/inbox-review";
import { planTasks, runTasks } from "@/lib/whatsapp-tasks/run";

// WhatsApp tasks (Puja, 21-Dec-26): one query / message / suggestion = one numbered record ("No. L-0001") = one WhatsApp message from the AI
// team number to Puja's number, through RabbitMQ (RABBITMQ_URL) to the notification-service. For the office scheduler with
// Authorization: Bearer JOB_SECRET, for example every 30 minutes 9 am to 7 pm (the first run of the day also sends the daily HR resend).
//   GET  /api/jobs/whatsapp-tasks   dry run: the exact messages, one per number, that a POST would send now. Nothing is written or sent.
//   POST /api/jobs/whatsapp-tasks   reads replies (matched by the number she starts with, or by the quoted message), makes records for new
//                                   inbox-review mails (INBOX_REVIEW_MAILBOX), sends records of a "sent again" type again with a new number,
//                                   then sends every queued record as its own message.
// Records for other tasks are made through /api/whatsapp-tasks/records; the job sends them. docs/whatsapp-task-engine.md has the trial checklist.
export const maxDuration = 300;

const inbox = () => {
  const { mailbox, query } = inboxReviewConfig();
  return mailbox ? { mailbox, read: () => readInboxReview(mailbox, query) } : null;
};
const failed = (e: unknown) => Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const { messages, inbox: mail } = await planTasks({ db: prismaDb(db), inbox: inbox() });
    return Response.json({ ok: true, sent: 0, count: messages.length, preview: messages, inbox: mail });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const off = await switchedOff("whatsapp-tasks");
  if (off) return off;
  try {
    const sql = prismaDb(db);
    const save = (actor: string, docket: string, field: "status" | "reverseAuction" | "lostStillScope", value: string) => updateField(db, actor, docket, field, value);
    // Replies first, so an answered record is not sent again today; the queue missing must not stop the sends.
    const replies = await readReplies({ db: sql, client: followupClient, notify: withNotifier, save }, readReplyQueue).catch((e) => {
      console.error("[WhatsAppTasks] reading replies", e);
      return { error: e instanceof Error ? e.message : String(e) };
    });
    if ("answered" in replies && replies.answered.length) changedOutside();
    await readPersonal(sql, readPersonalQueue, parseInbound).catch((e) => console.error("[WhatsAppTasks] reading Puja's messages", e));
    const run = await withNotifier((publish) => runTasks({ db: sql, publish, inbox: inbox() }));
    changedOutside();
    console.log(`[WhatsAppTasks] ${run.sent.length} sent, ${run.sentAgain.length} sent again, ${run.failed.length} failed, ${run.inbox.created.length} new inbox mails`);
    return Response.json({ ok: run.failed.length === 0, replies, ...run }, { status: run.failed.length ? 502 : 200 });
  } catch (e) {
    console.error("[WhatsAppTasks]", e);
    return failed(e);
  }
}
