// One run of the WhatsApp task job: new inbox-review mails become records, waiting records of a "sent again" type are sent again under a
// new number, then every queued record goes out as its own message. `planTasks` is the dry run: the exact messages, one per number, nothing
// written and nothing sent (the numbers shown for new records are the ones the sequence will give if no other run takes them first).
import type { Db } from "../tender/sql.ts";
import { toWhatsAppNumber } from "../tender/allocation-reminder.ts";
import { pujaPhone } from "../tender/whatsapp-log.ts";
import { buildText, formatNumber, peekNext, resendCandidates, resendDue, sendDue, type Publish } from "./engine.ts";
import { createInboxRecords, INBOX_TYPE, MAX_NEW_MAILS, inboxItems, newItems, type InboxMail } from "./inbox-review.ts";

export interface PlannedMessage { number: string; kind: "queued" | "new inbox mail" | "sent again"; type: string; to: string | null; text: string; replaces?: string }
export interface Deps { db: Db; now?: Date; /** The mails carrying the review label; absent = the inbox step is off. */ inbox?: { mailbox: string; read: () => Promise<InboxMail[]> } | null }

async function inboxStep(d: Deps) {
  if (!d.inbox) return { items: [], skipped: [], off: true as const };
  const { items, skipped } = inboxItems(await d.inbox.read(), d.inbox.mailbox);
  return { items: (await newItems(d.db, items)).slice(0, MAX_NEW_MAILS), skipped, off: false as const };
}

export async function planTasks(d: Deps) {
  const now = d.now ?? new Date();
  const messages: PlannedMessage[] = [];
  const typeLabel = async (code: string) => ((await d.db.query(`SELECT label FROM wa_followup_type WHERE code = $1`, [code])).rows[0]?.label as string | undefined) ?? code;
  for (const r of (await d.db.query(`SELECT label, type, phone, text FROM wa_followup WHERE status = 'queued' ORDER BY no`)).rows as { label: string; type: string; phone: string; text: string }[]) {
    messages.push({ number: r.label, kind: "queued", type: r.type, to: toWhatsAppNumber(r.phone), text: r.text });
  }
  let next = await peekNext(d.db);
  let inbox: { error?: string; skipped: { subject: string; why: string }[]; off: boolean } = { skipped: [], off: true };
  try {
    const s = await inboxStep(d);
    inbox = { skipped: s.skipped, off: s.off };
    const label = await typeLabel(INBOX_TYPE);
    for (const i of s.items) {
      const number = formatNumber(next++);
      messages.push({ number, kind: "new inbox mail", type: INBOX_TYPE, to: toWhatsAppNumber(pujaPhone()), text: buildText({ label: number, typeLabel: label, subject: i.subject, body: i.body }) });
    }
  } catch (e) {
    inbox = { skipped: [], off: false, error: e instanceof Error ? e.message : String(e) };
  }
  for (const c of await resendCandidates(d.db, now)) {
    const number = formatNumber(next++);
    messages.push({ number, kind: "sent again", type: c.type, to: toWhatsAppNumber(c.phone), replaces: c.label, text: buildText({ label: number, typeLabel: c.typeLabel, subject: c.subject, body: c.body, reminder: c.reminder }) });
  }
  return { messages, inbox };
}

export async function runTasks(d: Deps & { publish: Publish }) {
  const now = d.now ?? new Date();
  let inbox: { created: string[]; skipped: { subject: string; why: string }[]; off: boolean; error?: string } = { created: [], skipped: [], off: true };
  try {
    const s = await inboxStep(d);
    inbox = { created: (await createInboxRecords(d.db, s.items)).map((r) => r.label), skipped: s.skipped, off: s.off };
  } catch (e) {
    console.error("[WhatsAppTasks] inbox review", e);
    inbox = { created: [], skipped: [], off: false, error: e instanceof Error ? e.message : String(e) };
  }
  const again = (await resendDue(d.db, now)).map((r) => r.label);
  const { sent, failed } = await sendDue(d.db, d.publish, { now });
  return { inbox, sentAgain: again, sent, failed };
}
