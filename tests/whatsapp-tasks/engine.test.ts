// The WhatsApp task engine on a real Postgres (PGlite): numbering, one message per record, reply matching, the daily HR resend, the type registry.
import fs from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
process.env.TZ = "UTC";
import { PGlite } from "@electric-sql/pglite";
import type { WhatsAppNotification } from "../../lib/tender/allocation-reminder.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { buildText, createRecord, formatNumber, leadingNumber, quotedNumber, recordTaskReply, resendDue, saveTypeCell, sendDue } from "../../lib/whatsapp-tasks/engine.ts";
import { parseInbound } from "../../lib/tender/followup.ts";

const sql = (m: string) => fs.readFileSync(`prisma/migrations/${m}/migration.sql`, "utf8");
const PUJA = "918820044755";
let db: Db;
// One database for the file; each test starts from empty records and the sequence at 1. (The log's migration backfills from the follow-up record: not needed here.)
beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(sql("20261216170000_whatsapp_log").split("-- What was kept before this log")[0] + sql("20261221100000_whatsapp_task_engine"));
  db = pg as unknown as Db;
}, 60_000);
beforeEach(async () => {
  await db.query(`TRUNCATE wa_followup, whatsapp_log RESTART IDENTITY CASCADE`);
  await db.query(`ALTER SEQUENCE wa_followup_no_seq RESTART WITH 1`);
  delete process.env.WA_TASK_PREFIX;
});

const outbox = () => {
  const sent: WhatsAppNotification[] = [];
  return { sent, publish: async (p: WhatsAppNotification) => (sent.push(p), true) };
};
const at = (s: string) => new Date(s);
const one = async (q: string, p: unknown[] = []) => (await db.query(q, p)).rows[0];

describe("numbers and messages", () => {
  it("each record gets its own running number, never repeated, and its message starts with it", async () => {
    const a = await createRecord(db, { type: "inbox_query", subject: "Mail A", body: "Body A" });
    const b = await createRecord(db, { type: "suggestion", subject: "Idea B", body: "Body B" });
    const c = await createRecord(db, { type: "inbox_query", subject: "Mail C", body: "Body C" });
    expect([a.record.label, b.record.label, c.record.label]).toEqual(["L-0001", "L-0002", "L-0003"]);
    expect(a.record.text.split("\n")[0]).toBe("No. L-0001");
    expect(a.record.text).toContain("Inbox query: Mail A");
    expect(a.record.text).toContain('Reply starting with L-0001, for example "L-0001 approve".');
  });
  it("is one message per record: three records are three separate messages, each with one number", async () => {
    for (const s of ["A", "B", "C"]) await createRecord(db, { type: "inbox_query", subject: s, body: `body ${s}` });
    const { sent, publish } = outbox();
    const r = await sendDue(db, publish, { now: at("2026-12-21T05:00:00Z") });
    expect(r.sent.map((x) => x.label)).toEqual(["L-0001", "L-0002", "L-0003"]);
    expect(sent).toHaveLength(3);
    for (const m of sent) {
      expect(m.recipient.to).toBe(PUJA);
      expect(m.sender).toBe("reminder_engine");
      expect(m.text.match(/No\. L-\d{4}/g)).toHaveLength(1);
    }
    expect(new Set(sent.map((m) => m.id)).size).toBe(3);
    expect((await db.query(`SELECT status, sent_at FROM wa_followup ORDER BY no`)).rows.map((x) => x.status)).toEqual(["waiting", "waiting", "waiting"]);
    expect((await sendDue(db, publish)).sent).toHaveLength(0); // sent once
  });
  it("uses the app's own prefix (G for GMD, C for Ceebuild)", async () => {
    process.env.WA_TASK_PREFIX = "g";
    expect(formatNumber(12)).toBe("G-0012");
    expect((await createRecord(db, { type: "suggestion", subject: "s", body: "b" })).record.label).toBe("G-0001");
  });
  it("a failed send stays queued with the reason and goes again next run; the AI team's own number is never a recipient", async () => {
    await createRecord(db, { type: "suggestion", subject: "s", body: "b" });
    const r = await sendDue(db, async () => false);
    expect(r.failed).toEqual([{ label: "L-0001", error: "The message queue did not take it" }]);
    expect(await one(`SELECT status, send_error FROM wa_followup`)).toEqual({ status: "queued", send_error: "The message queue did not take it" });
    expect((await sendDue(db, outbox().publish)).sent).toHaveLength(1);
    await expect(createRecord(db, { type: "suggestion", subject: "x", body: "y", phone: "+91 70442 33151" })).rejects.toThrow(/AI team number/);
  });
  it("the same thing is not asked twice while one is open", async () => {
    const a = await createRecord(db, { type: "inbox_query", subject: "s", body: "b", sourceKey: "gmail:1" });
    const b = await createRecord(db, { type: "inbox_query", subject: "s", body: "b", sourceKey: "gmail:1" });
    expect([b.created, b.record.label]).toEqual([false, a.record.label]);
  });
  it("needs a known type", async () => {
    await expect(createRecord(db, { type: "nope", subject: "s", body: "b" })).rejects.toThrow(/Unknown follow-up type/);
  });
});

describe("replies", () => {
  const sendOne = async (type = "inbox_query") => {
    const r = await createRecord(db, { type, subject: "Mail", body: "Body" });
    await sendDue(db, outbox().publish, { now: at("2026-12-21T05:00:00Z") });
    return r.record.label;
  };
  it("reads the number she starts with, however it is written", () => {
    expect([leadingNumber("L-0012 approve"), leadingNumber("l12 ok"), leadingNumber("No. L-0012 yes"), leadingNumber("*L-0012* done"), leadingNumber("L-0012"), leadingNumber("Let me check"), leadingNumber("approve L-0012"), leadingNumber("L-12345678901")])
      .toEqual([12, 12, 12, 12, 12, null, null, null]);
    expect(quotedNumber("No. L-0012\nInbox query: x")).toBe(12);
    expect(quotedNumber("hello")).toBeNull();
  });
  it("saves her reply on the record by number, with what she wrote and when; status Replied", async () => {
    const label = await sendOne();
    const r = await recordTaskReply(db, { from: PUJA, text: `${label} forward to Tridip`, messageId: "w1", at: at("2026-12-21T06:30:00Z") });
    expect(r).toEqual({ matched: true, label });
    expect(await one(`SELECT status, reply_text, replied_at FROM wa_followup`)).toMatchObject({ status: "replied", reply_text: `${label} forward to Tridip`, replied_at: at("2026-12-21T06:30:00Z") });
    expect(await one(`SELECT count(*)::int AS n FROM whatsapp_log WHERE message_id = 'w1'`)).toEqual({ n: 1 }); // the raw log keeps it too
  });
  it("matches by the quoted message when she writes no number, and ignores everything else", async () => {
    const label = await sendOne();
    expect(await recordTaskReply(db, { from: PUJA, text: "approve", messageId: "w2", quoted: `No. ${label}\nInbox query: Mail` })).toEqual({ matched: true, label });
    expect(await recordTaskReply(db, { from: PUJA, text: "approve", messageId: "w3" })).toEqual({ matched: false }); // no number, no quote
    expect(await recordTaskReply(db, { from: PUJA, text: "L-0099 approve", messageId: "w4" })).toEqual({ matched: false }); // no such number
  });
  it("only the number the record was sent to can answer it; a message read twice is saved once", async () => {
    const label = await sendOne();
    expect(await recordTaskReply(db, { from: "919830012345", text: `${label} ok`, messageId: "x1" })).toEqual({ matched: false });
    await recordTaskReply(db, { from: "+91 88200 44755", text: `${label} ok`, messageId: "x2", at: at("2026-12-21T06:00:00Z") });
    expect(await recordTaskReply(db, { from: PUJA, text: `${label} ok`, messageId: "x2" })).toMatchObject({ duplicate: true });
    await recordTaskReply(db, { from: PUJA, text: `${label} also archive`, messageId: "x3", at: at("2026-12-21T07:00:00Z") });
    const row = await one(`SELECT reply_text, replied_at FROM wa_followup`);
    expect(row.reply_text).toBe(`${label} ok\n---\n[21-12-2026 12:30] ${label} also archive`); // first answer kept, the next added under it, in India time
    expect(row.replied_at).toEqual(at("2026-12-21T06:00:00Z"));
  });
  it("is reached from the docket follow-up's reader: the quoted text comes with the message", () => {
    const m = parseInbound({ event: "messages.upsert", data: { key: { id: "m1", remoteJid: `${PUJA}@s.whatsapp.net` }, message: { extendedTextMessage: { text: "approve", contextInfo: { quotedMessage: { conversation: "No. L-0012\nx" } } } }, messageTimestamp: 1797404400 } });
    expect(m?.quoted).toBe("No. L-0012\nx");
  });
});

describe("HR reply pending: sent again every day with a new number", () => {
  const hr = async (sentAt: string) => {
    const r = await createRecord(db, { type: "hr_reply_pending", subject: "Candidate Ravi Kumar, Kharagpur", body: "Interview feedback needed", sourceKey: "cv:ravi" });
    await sendDue(db, outbox().publish, { now: at(sentAt) });
    return r.record;
  };
  it("sends a fresh message under a NEW number the next day; the old one is superseded and linked both ways", async () => {
    const first = await hr("2026-12-20T05:00:00Z");
    expect(await resendDue(db, at("2026-12-20T11:00:00Z"))).toHaveLength(0); // same India day: not yet
    const made = await resendDue(db, at("2026-12-21T05:00:00Z"));
    expect(made.map((r) => r.label)).toEqual(["L-0002"]);
    expect(made[0].text.split("\n")[0]).toBe("No. L-0002");
    expect(made[0].text).toContain(`Reminder 1: first sent on 20-12-2026 as ${first.label}; still waiting for your reply.`);
    const rows = (await db.query(`SELECT label, status, supersedes, superseded_by FROM wa_followup ORDER BY no`)).rows;
    expect(rows).toEqual([{ label: "L-0001", status: "superseded", supersedes: null, superseded_by: 2 }, { label: "L-0002", status: "queued", supersedes: 1, superseded_by: null }]);
    const { sent, publish } = outbox();
    await sendDue(db, publish, { now: at("2026-12-21T05:01:00Z") });
    expect(sent).toHaveLength(1); // only the new message goes out
    // a third day: the chain goes on, still naming the first
    const third = await resendDue(db, at("2026-12-22T05:00:00Z"));
    expect(third[0].text).toContain(`Reminder 2: first sent on 20-12-2026 as L-0001`);
    expect(await one(`SELECT count(*)::int AS n FROM wa_followup WHERE status IN ('queued','waiting')`)).toEqual({ n: 1 }); // one open at a time
  });
  it("a record that has been answered is not sent again; neither is a type with no 'sent again' instruction", async () => {
    const hrRec = await hr("2026-12-20T05:00:00Z");
    await createRecord(db, { type: "suggestion", subject: "s", body: "b" });
    await sendDue(db, outbox().publish, { now: at("2026-12-20T05:00:00Z") });
    await recordTaskReply(db, { from: PUJA, text: `${hrRec.label} will reply today`, messageId: "h1" });
    expect(await resendDue(db, at("2026-12-22T05:00:00Z"))).toHaveLength(0);
  });
  it("an answer to the OLD number closes the newest one too, so it is not sent again", async () => {
    const first = await hr("2026-12-20T05:00:00Z");
    await resendDue(db, at("2026-12-21T05:00:00Z"));
    await sendDue(db, outbox().publish, { now: at("2026-12-21T05:01:00Z") });
    const r = await recordTaskReply(db, { from: PUJA, text: `${first.label} call him tomorrow`, messageId: "h2", at: at("2026-12-21T06:00:00Z") });
    expect(r).toEqual({ matched: true, label: first.label, closed: "L-0002" });
    expect((await db.query(`SELECT label, status, reply_text FROM wa_followup ORDER BY no`)).rows).toEqual([
      { label: "L-0001", status: "superseded", reply_text: "L-0001 call him tomorrow" },
      { label: "L-0002", status: "replied", reply_text: "L-0001 call him tomorrow (written against L-0001)" }]);
    expect(await resendDue(db, at("2026-12-23T05:00:00Z"))).toHaveLength(0);
  });
  it("the day is the India day: sent 23:30 India time counts as that day, resent the next India morning", async () => {
    await hr("2026-12-20T18:00:00Z"); // 23:30 on 20 Dec in India
    expect(await resendDue(db, at("2026-12-20T18:25:00Z"))).toHaveLength(0);
    expect(await resendDue(db, at("2026-12-20T18:35:00Z"))).toHaveLength(1); // 00:05 on 21 Dec in India
  });
});

describe("the type registry", () => {
  it("holds the seeded types, HR sent again every day", async () => {
    const rows = (await db.query(`SELECT code, resend_every_days FROM wa_followup_type WHERE code <> 't' ORDER BY sort`)).rows;
    expect(rows.map((r) => r.code)).toEqual(["inbox_query", "hr_reply_pending", "costing_review", "costing_followup", "suggestion", "show_cause_alert", "industry_update"]);
    expect(rows.filter((r) => r.resend_every_days).map((r) => [r.code, r.resend_every_days])).toEqual([["hr_reply_pending", 1]]);
  });
  it("stores Puja's instruction, forward-to and resend days against a type; a bad value is refused", async () => {
    await db.query(`INSERT INTO wa_followup_type (code, label) VALUES ('t', 'Test type')`);
    expect(await saveTypeCell(db, "t", "instruction", " Forward to the named person, then archive. ", "puja")).toBeNull();
    expect(await saveTypeCell(db, "t", "forwardTo", "Tridip", "puja")).toBeNull();
    expect(await saveTypeCell(db, "t", "resendDays", "2", "puja")).toBeNull();
    expect(await one(`SELECT instruction, forward_to, resend_every_days, updated_by FROM wa_followup_type WHERE code = 't'`)).toEqual({ instruction: "Forward to the named person, then archive.", forward_to: "Tridip", resend_every_days: 2, updated_by: "puja" });
    expect(await saveTypeCell(db, "t", "resendDays", "", "puja")).toBeNull();
    expect((await one(`SELECT resend_every_days FROM wa_followup_type WHERE code = 't'`)).resend_every_days).toBeNull();
    expect(await saveTypeCell(db, "t", "resendDays", "0", "puja")).toMatch(/whole number/);
    expect(await saveTypeCell(db, "t", "label", "x", "puja")).toMatch(/cannot be changed/);
    expect(await saveTypeCell(db, "nope", "instruction", "x", "puja")).toMatch(/Unknown/);
  });
  it("buildText is the whole message", () => {
    expect(buildText({ label: "L-0007", typeLabel: "Suggestion", subject: "Cut the call", body: "Do it?" })).toBe('No. L-0007\nSuggestion: Cut the call\n\nDo it?\n\nReply starting with L-0007, for example "L-0007 approve".');
  });
});
