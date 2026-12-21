// "Laser inbox - review queries to Puja on WhatsApp", the part that can run in the app (Puja, 21-Dec-26). The n8n workflow "Laser inbox
// triage" labels the mails it cannot decide N8N-REVIEW and leaves them in the inbox. Each such mail becomes its own numbered record
// (type inbox_query), so Puja gets one WhatsApp message per mail and answers it by number. Read only (Gmail gmail.readonly): the app
// does not label, archive, forward or reply. What Puja answers is saved on the record; acting on it stays with Claude (see docs/whatsapp-task-engine.md).
import type { Db } from "../tender/sql.ts";
import { createRecord, indiaDate, type TaskRecord } from "./engine.ts";

export const INBOX_TYPE = "inbox_query";
export const DEFAULT_REVIEW_QUERY = "in:inbox label:N8N-REVIEW";
/** At most this many new mails are asked in one run (the rest wait for the next). */
export const MAX_NEW_MAILS = 30;

/** "Naveen Kumar <naveen@x.com>" -> name and address. */
const person = (h: string) => {
  const email = (/<([^>]+)>/.exec(h)?.[1] ?? h).trim();
  return { name: h.replace(/<[^>]*>/g, "").replace(/["']/g, "").trim() || email, email };
};

export interface InboxMail { threadId: string; messageId: string; sender: string; subject: string; receivedAt: Date; snippet: string; repliedByPuja: boolean }

/** INBOX_REVIEW_MAILBOX (one Laser address) and INBOX_REVIEW_QUERY (Gmail search words). No mailbox set = the step is off. */
export function inboxReviewConfig() {
  const mailbox = process.env.INBOX_REVIEW_MAILBOX?.trim().toLowerCase() ?? "";
  return { mailbox: /^[^@\s]+@laserpowerinfra\.com$/.test(mailbox) ? mailbox : null, query: process.env.INBOX_REVIEW_QUERY?.trim() || DEFAULT_REVIEW_QUERY };
}

/** Mails the rules already clear (CVs, aggregator notices, the workflow's own mails): Claude / n8n clear these, so Puja is not asked about them. */
export function clearedByRule(m: Pick<InboxMail, "sender" | "subject">, mailbox: string): string | null {
  const from = m.sender.toLowerCase();
  if (from.includes(mailbox) || /\b(n8n|daily summary)\b/i.test(m.subject)) return "own or n8n summary mail";
  if (/@(?:[\w-]+\.)*(wetransfer\.com|mstcecommerce\.com|mstcindia\.co\.in)\b/.test(from)) return "aggregator / transfer notice";
  if (/\b(resume|curriculum vitae|cv|job application|application for the post)\b/i.test(m.subject)) return "CV / job application";
  return null;
}

const URGENT = /reverse auction|show.?cause|notice of default|resign|complaint/i;
export const isUrgent = (m: Pick<InboxMail, "subject">) => URGENT.test(m.subject);

export interface InboxItem { sourceKey: string; subject: string; body: string; urgent: boolean }

/** One item per thread (its newest labelled mail), urgent first. `skipped` says why a mail is not asked. */
export function inboxItems(mails: InboxMail[], mailbox: string): { items: InboxItem[]; skipped: { subject: string; why: string }[] } {
  const newest = new Map<string, InboxMail>();
  for (const m of mails) {
    const have = newest.get(m.threadId);
    if (!have || m.receivedAt > have.receivedAt) newest.set(m.threadId, m);
  }
  const items: InboxItem[] = [], skipped: { subject: string; why: string }[] = [];
  for (const m of newest.values()) {
    const why = m.repliedByPuja ? "Puja has already replied in the thread" : clearedByRule(m, mailbox);
    if (why) {
      skipped.push({ subject: m.subject, why });
      continue;
    }
    const p = person(m.sender);
    const urgent = isUrgent(m);
    const k = new Date(m.receivedAt.getTime() + 5.5 * 3600_000).toISOString().slice(11, 16);
    items.push({
      sourceKey: `gmail:${m.threadId}:${m.messageId}`,
      urgent,
      subject: `${urgent ? "Urgent - " : ""}${p.name} - ${m.subject}`.slice(0, 160),
      body: [`From: ${p.name} <${p.email}>`, `Received: ${indiaDate(m.receivedAt)} ${k}`, `Subject: ${m.subject}`, m.snippet.replace(/\s+/g, " ").trim().slice(0, 280), "",
        "What should I do with this mail? For example: forward to <name>, reply with <text>, approve, or archive."].filter((l, i) => l || i > 3).join("\n"),
    });
  }
  items.sort((a, b) => Number(b.urgent) - Number(a.urgent));
  return { items, skipped };
}

/** Keeps the items with no record yet (any status: an answered or superseded mail is not asked again; a newer mail in the thread is a new item). */
export async function newItems(db: Db, items: InboxItem[]): Promise<InboxItem[]> {
  if (!items.length) return [];
  const have = new Set(((await db.query(`SELECT source_key FROM wa_followup WHERE type = $1 AND source_key = ANY($2::text[])`, [INBOX_TYPE, items.map((i) => i.sourceKey)])).rows as { source_key: string }[]).map((r) => r.source_key));
  return items.filter((i) => !have.has(i.sourceKey));
}

export async function createInboxRecords(db: Db, items: InboxItem[]): Promise<TaskRecord[]> {
  const made: TaskRecord[] = [];
  for (const i of items) {
    const r = await createRecord(db, { type: INBOX_TYPE, subject: i.subject, body: i.body, sourceKey: i.sourceKey });
    if (r.created) made.push(r.record);
  }
  return made;
}
