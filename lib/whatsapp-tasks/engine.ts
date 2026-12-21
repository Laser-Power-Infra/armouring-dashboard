// WhatsApp task engine (Puja, 21-Dec-26). One query / message / suggestion = one record = one WhatsApp message that starts with its own
// number ("No. L-0001"; L = this Laser app, G- the GMD app, C- the Ceebuild app) and goes from the AI team number to Puja's number.
// Nothing here clubs records into one message, nothing uses WhatsApp Web, nothing goes to Puja's "message yourself" chat.
//   - Numbers come from the sequence wa_followup_no_seq: a number is never handed out twice (a failed insert leaves a gap, not a repeat).
//   - Every record has a type (wa_followup_type) holding Puja's instruction for it; a type with resend_every_days (HR reply pending: 1)
//     is sent again as a NEW message with a NEW number; the old record becomes "superseded" and links to the new one.
//   - A reply is matched to its record by the number Puja writes at the start ("L-0012 approve") or by the message she quoted.
import { randomUUID } from "node:crypto";
import { toWhatsAppNumber, type WhatsAppNotification } from "../tender/allocation-reminder.ts";
import { inTransaction, type Db } from "../tender/sql.ts";
import { isPuja, logTaskReply, pujaPhone } from "../tender/whatsapp-log.ts";

export type Publish = (payload: WhatsAppNotification) => Promise<boolean>;
export type Status = "queued" | "waiting" | "replied" | "superseded";

/** The letter(s) of this app's numbers: L for Laser (GMD app G, Ceebuild app C). */
export const numberPrefix = () => (process.env.WA_TASK_PREFIX?.trim().toUpperCase() || "L").replace(/[^A-Z]/g, "").slice(0, 3) || "L";
export const formatNumber = (no: number | bigint) => `${numberPrefix()}-${String(no).padStart(4, "0")}`;

/** The WhatsApp number the AI team sends from: a record is never addressed to it (that would be its own chat). */
export const senderNumber = () => (process.env.WHATSAPP_SENDER_NUMBER?.trim() || "917044233151").replace(/\D/g, "");
const tail10 = (s: string) => s.replace(/\D/g, "").slice(-10);

const pad2 = (n: number) => String(n).padStart(2, "0");
/** India time: dd-mm-yyyy. */
export const indiaDate = (d: Date) => {
  const k = new Date(d.getTime() + 5.5 * 3600_000);
  return `${pad2(k.getUTCDate())}-${pad2(k.getUTCMonth() + 1)}-${k.getUTCFullYear()}`;
};
/** India time: yyyy-mm-dd. */
export const indiaDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

export interface Reminder { firstLabel: string; firstSent: Date; times: number }

/** The exact message: its own number on the first line, then the type and subject, the body, a reminder note when it is sent again, and how to reply. */
export function buildText(o: { label: string; typeLabel: string; subject: string; body: string; reminder?: Reminder }): string {
  return [
    `No. ${o.label}`,
    `${o.typeLabel}: ${o.subject}`,
    "",
    o.body.trim(),
    ...(o.reminder ? ["", `Reminder ${o.reminder.times}: first sent on ${indiaDate(o.reminder.firstSent)} as ${o.reminder.firstLabel}; still waiting for your reply.`] : []),
    "",
    `Reply starting with ${o.label}, for example "${o.label} approve".`,
  ].join("\n");
}

export interface NewRecord { type: string; subject: string; body: string; phone?: string; sourceKey?: string | null; supersedes?: number | null; reminder?: Reminder }
export interface TaskRecord { id: number; no: number; label: string; type: string; subject: string; text: string; phone: string; status: Status }

/** The next number the sequence will hand out (a preview only: another run may take it first). */
export async function peekNext(db: Db): Promise<number> {
  const r = (await db.query(`SELECT last_value::text AS last, is_called FROM wa_followup_no_seq`)).rows[0];
  return Number(r.last) + (r.is_called ? 1 : 0);
}

const asRecord = (r: TaskRecord & { id: unknown; no: unknown }): TaskRecord => ({ ...r, id: Number(r.id), no: Number(r.no) });

/**
 * Creates one record (status queued; sendDue sends it). The same type and source_key while one is still open returns that one
 * (`created: false`), so a mail or docket is never asked about twice at once.
 */
export async function createRecord(db: Db, n: NewRecord): Promise<{ created: boolean; record: TaskRecord }> {
  const type = (await db.query(`SELECT code, label FROM wa_followup_type WHERE code = $1`, [n.type])).rows[0] as { code: string; label: string } | undefined;
  if (!type) throw new Error(`Unknown follow-up type "${n.type}"`);
  const phone = toWhatsAppNumber(n.phone ?? pujaPhone());
  if (!phone) throw new Error("The record has no usable WhatsApp number");
  if (tail10(phone) === tail10(senderNumber())) throw new Error("A record is never addressed to the AI team number itself");
  const subject = n.subject.trim().slice(0, 200);
  if (!subject || !n.body.trim()) throw new Error("A record needs a subject and a message");
  const open = async () => n.sourceKey
    ? ((await db.query(`SELECT * FROM wa_followup WHERE type = $1 AND source_key = $2 AND status IN ('queued', 'waiting') ORDER BY no LIMIT 1`, [n.type, n.sourceKey])).rows[0] as TaskRecord | undefined)
    : undefined;
  const have = await open();
  if (have) return { created: false, record: asRecord(have) };
  const no = Number((await db.query(`SELECT nextval('wa_followup_no_seq')::text AS no`)).rows[0].no);
  const label = formatNumber(no);
  const text = buildText({ label, typeLabel: type.label, subject, body: n.body, reminder: n.reminder });
  try {
    const row = (await db.query(`INSERT INTO wa_followup (no, label, type, subject, body, text, source_key, phone, supersedes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, no, label, type, subject, text, phone, status`, [no, label, n.type, subject, n.body.trim(), text, n.sourceKey ?? null, phone, n.supersedes ?? null])).rows[0];
    return { created: true, record: asRecord(row) };
  } catch (e) {
    const again = await open(); // another run took the same source between the check and the insert
    if (again) return { created: false, record: asRecord(again) };
    throw e;
  }
}

/** Sends every queued record as its own message, oldest number first; one that fails stays queued with the reason and is tried again next run. */
export async function sendDue(db: Db, publish: Publish, { now = new Date(), limit = 40 }: { now?: Date; limit?: number } = {}) {
  const queued = (await db.query(`SELECT id, label, phone, text FROM wa_followup WHERE status = 'queued' ORDER BY no LIMIT $1`, [limit])).rows as { id: number; label: string; phone: string; text: string }[];
  const sent: { label: string; to: string }[] = [], failed: { label: string; error: string }[] = [];
  for (const r of queued) {
    const to = toWhatsAppNumber(r.phone);
    const fail = async (error: string) => {
      failed.push({ label: r.label, error });
      await db.query(`UPDATE wa_followup SET send_error = $2 WHERE id = $1`, [r.id, error]);
    };
    if (!to || tail10(to) === tail10(senderNumber())) {
      await fail("No usable recipient number");
      continue;
    }
    const id = randomUUID();
    let ok = false;
    try {
      ok = await publish({ id, version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to }, text: r.text });
    } catch (e) {
      await fail(e instanceof Error ? e.message : String(e));
      continue;
    }
    if (!ok) {
      await fail("The message queue did not take it");
      continue;
    }
    await db.query(`UPDATE wa_followup SET status = 'waiting', sent_at = $2, message_id = $3, send_error = NULL WHERE id = $1 AND status = 'queued'`, [r.id, now, id]);
    sent.push({ label: r.label, to });
  }
  return { sent, failed };
}

// ── Sent again (HR reply pending: every day, as a new message with a new number) ──────────────────────────────────────────

export interface ResendCandidate { id: number; label: string; type: string; typeLabel: string; subject: string; body: string; phone: string; sourceKey: string | null; reminder: Reminder }

/** Waiting records whose type says "sent again every N days" and whose last send was N or more India days ago. Read only. */
export async function resendCandidates(db: Db, now: Date): Promise<ResendCandidate[]> {
  const rows = (await db.query(`SELECT f.id, f.label, f.type, t.label AS type_label, f.subject, f.body, f.phone, f.source_key
      FROM wa_followup f JOIN wa_followup_type t ON t.code = f.type
      WHERE f.status = 'waiting' AND t.resend_every_days IS NOT NULL AND f.sent_at IS NOT NULL
        AND (f.sent_at AT TIME ZONE 'Asia/Kolkata')::date <= $1::date - t.resend_every_days
      ORDER BY f.no`, [indiaDay(now)])).rows as { id: number; label: string; type: string; type_label: string; subject: string; body: string; phone: string; source_key: string | null }[];
  const out: ResendCandidate[] = [];
  for (const r of rows) {
    // The first message of the chain and how many times it has gone out.
    const first = (await db.query(`WITH RECURSIVE chain AS (
        SELECT id, supersedes, label, sent_at, 1 AS n FROM wa_followup WHERE id = $1
        UNION ALL SELECT f.id, f.supersedes, f.label, f.sent_at, c.n + 1 FROM wa_followup f JOIN chain c ON f.id = c.supersedes)
      SELECT label, sent_at, n FROM chain ORDER BY n DESC LIMIT 1`, [r.id])).rows[0] as { label: string; sent_at: Date; n: number };
    out.push({ id: Number(r.id), label: r.label, type: r.type, typeLabel: r.type_label, subject: r.subject, body: r.body, phone: r.phone, sourceKey: r.source_key,
      reminder: { firstLabel: first.label, firstSent: new Date(first.sent_at), times: Number(first.n) } });
  }
  return out;
}

/** The old record becomes superseded and links to the new one (new number, queued). Old and new change together or not at all. */
export async function resendOne(db: Db, c: ResendCandidate): Promise<TaskRecord | null> {
  return inTransaction(db, async () => {
    const closed = await db.query(`UPDATE wa_followup SET status = 'superseded' WHERE id = $1 AND status = 'waiting' RETURNING id`, [c.id]);
    if (!closed.rows.length) return null; // answered or already sent again a moment ago
    const { record } = await createRecord(db, { type: c.type, subject: c.subject, body: c.body, phone: c.phone, sourceKey: c.sourceKey, supersedes: c.id, reminder: c.reminder });
    await db.query(`UPDATE wa_followup SET superseded_by = $2 WHERE id = $1`, [c.id, record.id]);
    return record;
  });
}

export async function resendDue(db: Db, now: Date): Promise<TaskRecord[]> {
  const made: TaskRecord[] = [];
  for (const c of await resendCandidates(db, now)) {
    const r = await resendOne(db, c);
    if (r) made.push(r);
  }
  return made;
}

// ── Replies ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The number a reply starts with: "L-0012 approve", "l12 ok", "No. L-0012", "*L-0012* yes". Null when it starts with none. */
export function leadingNumber(text: string): number | null {
  const m = new RegExp(`^[\\s*_~>"'(\\[]*(?:no\\.?\\s*)?${numberPrefix()}[-\\s]?0*(\\d{1,9})(?!\\d)`, "i").exec(text);
  return m ? Number(m[1]) : null;
}
/** The number of the message she quoted ("No. L-0012" is its first line). */
export function quotedNumber(quoted: string | undefined): number | null {
  const m = quoted ? new RegExp(`^[\\s*_~>]*no\\.?\\s*${numberPrefix()}-0*(\\d{1,9})(?!\\d)`, "i").exec(quoted) : null;
  return m ? Number(m[1]) : null;
}

export interface ReplyIn { from: string; text: string; messageId: string | null; at?: Date; quoted?: string }

/**
 * Saves a reply on the record it answers, matched by the leading number, else by the quoted message; only the phone the record was sent to
 * can answer it. Keeps what she wrote and when. A second message to the same record is added under the first; a reply to a record that was
 * sent again also closes the newest one (the question is answered). `matched: false` = not a reply to any numbered message.
 */
export async function recordTaskReply(db: Db, msg: ReplyIn, now = new Date()): Promise<{ matched: false } | { matched: true; label: string; duplicate?: boolean; closed?: string }> {
  const no = leadingNumber(msg.text) ?? quotedNumber(msg.quoted);
  if (no === null) return { matched: false }; // most messages: no database access at all
  if (msg.messageId && (await db.query(`SELECT 1 FROM wa_followup WHERE reply_message_id = $1`, [msg.messageId])).rows.length) return { matched: true, label: "", duplicate: true };
  const rec = (await db.query(`SELECT id, label, phone, status, reply_text, superseded_by FROM wa_followup WHERE no = $1`, [no])).rows[0] as { id: number; label: string; phone: string; status: Status; reply_text: string | null; superseded_by: number | null } | undefined;
  if (!rec || tail10(rec.phone) !== tail10(msg.from) || rec.status === "queued") return { matched: false };
  const at = msg.at ?? now;
  const text = msg.text.trim().slice(0, 4000);
  const stamp = `[${indiaDate(at)} ${new Date(at.getTime() + 5.5 * 3600_000).toISOString().slice(11, 16)}] `;
  if (rec.reply_text) {
    await db.query(`UPDATE wa_followup SET reply_text = reply_text || E'\\n---\\n' || $2 WHERE id = $1`, [rec.id, stamp + text]);
  } else {
    await db.query(`UPDATE wa_followup SET reply_text = $2, replied_at = $3, reply_message_id = $4, status = CASE WHEN status = 'waiting' THEN 'replied' ELSE status END WHERE id = $1`, [rec.id, text, at, msg.messageId]);
  }
  // A record sent again: the answer to the old number answers the newest one too.
  let closed: string | undefined;
  if (rec.status === "superseded") {
    let head: { id: number; label: string; status: Status; superseded_by: number | null } | undefined = { id: rec.id, label: rec.label, status: rec.status, superseded_by: rec.superseded_by };
    for (let i = 0; i < 100 && head?.status === "superseded" && head.superseded_by; i++) {
      head = (await db.query(`SELECT id, label, status, superseded_by FROM wa_followup WHERE id = $1`, [head.superseded_by])).rows[0];
    }
    if (head && head.status === "waiting") {
      await db.query(`UPDATE wa_followup SET status = 'replied', reply_text = $2, replied_at = $3 WHERE id = $1`, [head.id, `${text} (written against ${rec.label})`, at]);
      closed = head.label;
    }
  }
  if (isPuja(msg.from)) await logTaskReply(db, { from: msg.from, text: msg.text, messageId: msg.messageId, at: msg.at }); // the raw log keeps her answer too
  return { matched: true, label: rec.label, ...(closed ? { closed } : {}) };
}

// ── The type registry ──────────────────────────────────────────────────────────────────────────────────────────────────

export const TYPE_COLUMNS = ["instruction", "forwardTo", "resendDays"] as const;
export type TypeColumn = (typeof TYPE_COLUMNS)[number];

/** One cell of the Follow-up types table: Puja's instruction, who to forward to, or how many days before it is sent again (blank = never). Returns an error text or null. */
export async function saveTypeCell(db: Db, code: string, column: string, value: string, actor: string): Promise<string | null> {
  if (!(TYPE_COLUMNS as readonly string[]).includes(column)) return "This column cannot be changed.";
  const text = value.trim();
  let set: string, param: unknown;
  if (column === "resendDays") {
    if (text && !/^[1-9]\d{0,2}$/.test(text)) return "Enter a whole number of days (1 = every day), or leave it blank for never.";
    set = "resend_every_days = $2";
    param = text ? Number(text) : null;
  } else {
    set = column === "instruction" ? "instruction = $2" : "forward_to = $2";
    param = text.slice(0, 2000);
  }
  const r = await db.query(`UPDATE wa_followup_type SET ${set}, updated_by = $3, updated_at = now() WHERE code = $1 RETURNING code`, [code, param, actor]);
  return r.rows.length ? null : "Unknown follow-up type.";
}
