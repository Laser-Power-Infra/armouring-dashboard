// The job: the dry run shows exactly what a real run sends (one message per number), the inbox-review step, and the tab's two tables on a real database.
import fs from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
process.env.TZ = "UTC";
import { PGlite } from "@electric-sql/pglite";
import type { WhatsAppNotification } from "../../lib/tender/allocation-reminder.ts";
import type { SqlTableDef } from "../../lib/tables/defs.ts";
import { EMAILS_REVIEW_TABLES } from "../../lib/tables/defs-emails-review.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { createRecord, recordTaskReply, resendDue, sendDue } from "../../lib/whatsapp-tasks/engine.ts";
import { clearedByRule, inboxItems, inboxReviewConfig, type InboxMail } from "../../lib/whatsapp-tasks/inbox-review.ts";
import { planTasks, runTasks } from "../../lib/whatsapp-tasks/run.ts";

const sql = (m: string) => fs.readFileSync(`prisma/migrations/${m}/migration.sql`, "utf8");
const PUJA = "918820044755";
const BOX = "puja.agarwal@laserpowerinfra.com";
let db: Db;
beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(sql("20261216170000_whatsapp_log").split("-- What was kept before this log")[0] + sql("20261221100000_whatsapp_task_engine"));
  db = pg as unknown as Db;
}, 60_000);
beforeEach(async () => {
  await db.query(`TRUNCATE wa_followup, whatsapp_log RESTART IDENTITY CASCADE`);
  await db.query(`ALTER SEQUENCE wa_followup_no_seq RESTART WITH 1`);
});

const mail = (o: Partial<InboxMail> & { threadId: string }): InboxMail => ({ messageId: `m-${o.threadId}`, sender: "Naveen Kumar <naveen@client.com>", subject: "Quotation query", receivedAt: new Date("2026-12-21T04:00:00Z"), snippet: "Please confirm the delivery.", repliedByPuja: false, ...o });
const MAILS = [
  mail({ threadId: "t1", subject: "Need revised offer" }),
  mail({ threadId: "t2", subject: "Reverse auction today 4 pm", sender: "IREPS <ra@ireps.gov.in>" }),
  mail({ threadId: "t3", subject: "Resume for Sr Engineer" }),
  mail({ threadId: "t4", subject: "Please advise", repliedByPuja: true }),
  mail({ threadId: "t1", messageId: "m-t1-old", subject: "Need revised offer", receivedAt: new Date("2026-12-20T04:00:00Z") }), // an older mail of the same thread
  mail({ threadId: "t5", subject: "Your files", sender: "WeTransfer <noreply@wetransfer.com>" }),
];
const reader = (mails: InboxMail[] | Error) => ({ mailbox: BOX, read: async () => { if (mails instanceof Error) throw mails; return mails; } });

describe("inbox review", () => {
  it("is one item per thread, urgent first; CVs, aggregator notices and mails she already answered are not asked", () => {
    const { items, skipped } = inboxItems(MAILS, BOX);
    expect(items.map((i) => i.subject)).toEqual(["Urgent - IREPS - Reverse auction today 4 pm", "Naveen Kumar - Need revised offer"]);
    expect(items[1].sourceKey).toBe("gmail:t1:m-t1");
    expect(items[1].body).toContain("From: Naveen Kumar <naveen@client.com>");
    expect(items[1].body).toContain("Received: 21-12-2026 09:30");
    expect(skipped.map((s) => s.why).sort()).toEqual(["CV / job application", "Puja has already replied in the thread", "aggregator / transfer notice"]);
    expect(clearedByRule({ sender: BOX, subject: "x" }, BOX)).toBe("own or n8n summary mail");
  });
  it("needs INBOX_REVIEW_MAILBOX, a Laser address", () => {
    process.env.INBOX_REVIEW_MAILBOX = "someone@gmail.com";
    expect(inboxReviewConfig().mailbox).toBeNull();
    process.env.INBOX_REVIEW_MAILBOX = " Puja.Agarwal@laserpowerinfra.com ";
    expect(inboxReviewConfig()).toEqual({ mailbox: BOX, query: "in:inbox label:N8N-REVIEW" });
    delete process.env.INBOX_REVIEW_MAILBOX;
  });
});

describe("the job", () => {
  it("the dry run shows exactly what a real run sends: same numbers, same texts, same order, one per number; and writes nothing", async () => {
    await createRecord(db, { type: "suggestion", subject: "Earlier idea", body: "Queued before this run" });
    await createRecord(db, { type: "hr_reply_pending", subject: "Candidate Ravi", body: "Feedback needed", sourceKey: "cv:ravi" });
    // the HR one was sent yesterday
    await db.query(`UPDATE wa_followup SET status = 'waiting', sent_at = '2026-12-20T05:00:00Z' WHERE type = 'hr_reply_pending'`);
    const now = new Date("2026-12-21T05:00:00Z");
    const before = (await db.query(`SELECT count(*)::int AS n, (SELECT last_value FROM wa_followup_no_seq)::int AS seq FROM wa_followup`)).rows[0];

    const plan = await planTasks({ db, now, inbox: reader(MAILS) });
    expect((await db.query(`SELECT count(*)::int AS n, (SELECT last_value FROM wa_followup_no_seq)::int AS seq FROM wa_followup`)).rows[0]).toEqual(before); // nothing written
    expect(plan.messages.map((m) => [m.number, m.kind])).toEqual([["L-0001", "queued"], ["L-0003", "new inbox mail"], ["L-0004", "new inbox mail"], ["L-0005", "sent again"]]);
    expect(plan.messages.find((m) => m.kind === "sent again")?.replaces).toBe("L-0002");
    expect(plan.inbox.skipped).toHaveLength(3);

    const sent: WhatsAppNotification[] = [];
    const run = await runTasks({ db, now, inbox: reader(MAILS), publish: async (p) => (sent.push(p), true) });
    expect(sent.map((m) => m.text)).toEqual(plan.messages.map((m) => m.text));
    expect(sent.map((m) => m.text.split("\n")[0])).toEqual(["No. L-0001", "No. L-0003", "No. L-0004", "No. L-0005"]);
    expect(sent.every((m) => m.recipient.to === PUJA)).toBe(true);
    expect(sent.every((m) => (m.text.match(/No\. L-/g) ?? []).length === 1)).toBe(true); // never several numbers in one message
    expect(run).toMatchObject({ sentAgain: ["L-0005"], inbox: { created: ["L-0003", "L-0004"] }, failed: [] });
    expect(await resendDue(db, now)).toHaveLength(0);
    // a second run the same day sends nothing new: the mails already have records, the HR one was sent today
    const again: WhatsAppNotification[] = [];
    await runTasks({ db, now, inbox: reader(MAILS), publish: async (p) => (again.push(p), true) });
    expect(again).toHaveLength(0);
  });
  it("without a mailbox the inbox step is off; a Gmail error is reported and the queued records still go out", async () => {
    await createRecord(db, { type: "suggestion", subject: "s", body: "b" });
    expect((await planTasks({ db, inbox: null })).inbox).toMatchObject({ off: true });
    const sent: WhatsAppNotification[] = [];
    const run = await runTasks({ db, inbox: reader(new Error("Gmail refused")), publish: async (p) => (sent.push(p), true) });
    expect(run.inbox.error).toBe("Gmail refused");
    expect(sent).toHaveLength(1);
  });
  it("her answer by number is kept, and a mail she answered is not asked again", async () => {
    const first: WhatsAppNotification[] = [];
    await runTasks({ db, inbox: reader(MAILS.slice(0, 1)), publish: async (p) => (first.push(p), true) });
    await recordTaskReply(db, { from: PUJA, text: "L-0001 forward to Tridip", messageId: "r1" });
    const again: WhatsAppNotification[] = [];
    await runTasks({ db, now: new Date("2026-12-23T05:00:00Z"), inbox: reader(MAILS.slice(0, 1)), publish: async (p) => (again.push(p), true) });
    expect(again).toHaveLength(0); // answered, and the mail still carries the label until Claude acts: not asked again
  });
});

describe("the tab's tables", () => {
  const rows = async (name: "emails-whatsapp-tasks" | "emails-whatsapp-types") => {
    const def = EMAILS_REVIEW_TABLES[name] as SqlTableDef;
    const src = def.source({ machine: "EMAILS", since: new Date() });
    const r = (await (db as unknown as PGlite).query<Record<string, unknown>>(`SELECT * FROM ${src.text} ORDER BY 1`, src.values as unknown[])).rows;
    expect(def.columns.filter((c) => r[0] && !(c.key in r[0]))).toEqual([]); // every column is served
    return r;
  };
  it("the records table: number, type, subject, message, sent at, status, reply, replied at, instruction", async () => {
    const hr = (await createRecord(db, { type: "hr_reply_pending", subject: "Candidate Ravi", body: "Feedback needed", sourceKey: "cv:ravi" })).record;
    await createRecord(db, { type: "inbox_query", subject: "Mail", body: "Body" });
    await createRecord(db, { type: "suggestion", subject: "Idea", body: "Do it?" });
    await sendDue(db, async () => true, { now: new Date("2026-12-20T05:00:00Z") });
    await createRecord(db, { type: "costing_review", subject: "UIC draft", body: "Not sent yet" });
    await resendDue(db, new Date("2026-12-21T05:00:00Z"));
    await recordTaskReply(db, { from: PUJA, text: "L-0002 archive", messageId: "q1", at: new Date("2026-12-20T07:00:00Z") });
    const r = await rows("emails-whatsapp-tasks");
    const by = (n: string) => r.find((x) => x.number === n)!;
    expect(r.map((x) => x.number)).toEqual(["L-0001", "L-0002", "L-0003", "L-0004", "L-0005"]);
    expect(by(hr.label)).toMatchObject({ status: "Superseded", note: "Sent again as L-0005", type: "HR reply pending" });
    expect(by("L-0002")).toMatchObject({ status: "Replied", reply: "L-0002 archive", repliedAt: "20-12-2026 12:30", instruction: "Not recorded yet" });
    expect(by("L-0003").status).toBe("Waiting");
    expect(by("L-0004").status).toBe("Not sent yet");
    expect(by("L-0005")).toMatchObject({ status: "Not sent yet", note: "Sent again; replaces L-0001" });
    expect(by("L-0001").instruction).toMatch(/Sent again every day/);
    expect(by("L-0001").message).toMatch(/^No\. L-0001\n/);
  });
  it("the types table", async () => {
    const r = await rows("emails-whatsapp-types");
    expect(r.find((x) => x.id === "hr_reply_pending")).toMatchObject({ label: "HR reply pending", resendDays: "1", open: 0, total: 0 });
    expect(r).toHaveLength(7);
  });
});
