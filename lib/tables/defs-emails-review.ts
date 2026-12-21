// Emails review (Puja, 17-Dec-26): the mail triage log and the documents saved from mails, read live from their two sheets.
// Admins and developers only: the log holds HR, legal and complaint mails of every group company. The sheet reader is
// loaded inside rows(), so nothing of googleapis comes into code that imports the table list.
import { Prisma } from "../generated/prisma/client.ts";
import { pujaPhone, TO_PUJA } from "../tender/whatsapp-log.ts";
import type { ColumnDef, RowsTableDef, SqlTableDef } from "./defs.ts";

const ROLES = ["admin"] as const;
const MAIL_COLUMNS: ColumnDef[] = [
  { key: "id", label: "Id", kind: "text", hidden: true },
  { key: "due", label: "Due", kind: "text", tones: { Escalate: "critical", "Reminder due": "warning", "In time": "neutral", Closed: "good" } },
  { key: "daysOpen", label: "Days open", kind: "number", format: "int" },
  { key: "date", label: "Mail date", kind: "day" },
  { key: "mailType", label: "Mail type", kind: "text" },
  { key: "subject", label: "Subject", kind: "text", wrap: true },
  { key: "from", label: "From", kind: "text" },
  { key: "party", label: "Company / client", kind: "text" },
  { key: "action", label: "Action taken", kind: "text", wrap: true },
  { key: "forwardedTo", label: "Forwarded to", kind: "text" },
  { key: "awaited", label: "Reply awaited from", kind: "text" },
  { key: "status", label: "Status", kind: "text" },
  { key: "notes", label: "Notes", kind: "text", wrap: true },
  { key: "mail", label: "Mail", kind: "text", link: true },
];

type Pick = "open" | "forwarded" | "all";
const mails = (name: string, title: string, pick: Pick): RowsTableDef => ({
  name,
  title,
  columns: MAIL_COLUMNS,
  defaultSort: pick === "open" ? { key: "daysOpen", dir: "desc" } : { key: "date", dir: "desc" },
  defaultSize: 50,
  roles: ROLES,
  rows: async () => {
    const [{ loadReviewMails }, { isForwarded, isOpen }] = await Promise.all([import("../emails-review/data.ts"), import("../emails-review/rows.ts")]);
    const rows = await loadReviewMails();
    return pick === "open" ? rows.filter(isOpen) : pick === "forwarded" ? rows.filter(isForwarded) : rows;
  },
});

const DOCUMENTS: RowsTableDef = {
  name: "emails-documents",
  title: "Documents from mails",
  columns: [
    { key: "id", label: "Id", kind: "text", hidden: true },
    { key: "date", label: "Mail date", kind: "day" },
    { key: "company", label: "Company", kind: "text" },
    { key: "docType", label: "Document type", kind: "text" },
    { key: "status", label: "Status", kind: "text" },
    { key: "fileName", label: "File", kind: "text", wrap: true },
    { key: "party", label: "Client / label", kind: "text" },
    { key: "subject", label: "Mail subject", kind: "text", wrap: true },
    { key: "from", label: "From", kind: "text" },
    { key: "docket", label: "Docket no.", kind: "text", copy: true },
    { key: "po", label: "PO / LOA no.", kind: "text", copy: true },
    { key: "chain", label: "Flow chain", kind: "text" },
    { key: "duplicate", label: "Duplicate check", kind: "text" },
    { key: "drive", label: "Document", kind: "text", link: true },
    { key: "mail", label: "Mail", kind: "text", link: true },
  ],
  defaultSort: { key: "date", dir: "desc" },
  defaultSize: 50,
  roles: ROLES,
  rows: async () => (await import("../emails-review/data.ts")).loadReviewDocuments(),
};

// WhatsApp Tasks, the numbered records (Puja, 21-Dec-26; lib/whatsapp-tasks): one row = one message "No. L-0001" = one query, message or suggestion.
// Status: Waiting (sent, no reply yet), Replied (her answer is kept with its time), Superseded (sent again under a new number, which the note names);
// "Not sent yet" is a record the next job run sends. Her instruction for the record's type shows in every row.
const WHATSAPP_RECORDS: SqlTableDef = {
  name: "emails-whatsapp-tasks",
  title: "WhatsApp tasks",
  roles: ROLES,
  source: () => Prisma.sql`(
    SELECT f.id::text AS id, f.no::int AS "no", f.label AS "number", t.label AS "type", f.subject, f.text AS "message", f.sent_at AS "sentAt",
           CASE f.status WHEN 'queued' THEN 'Not sent yet' WHEN 'waiting' THEN 'Waiting' WHEN 'replied' THEN 'Replied' ELSE 'Superseded' END AS "status",
           f.reply_text AS "reply", to_char(f.replied_at AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH24:MI') AS "repliedAt",
           coalesce(nullif(btrim(t.instruction), ''), 'Not recorded yet') AS "instruction", f.phone AS "to",
           CASE WHEN f.send_error IS NOT NULL THEN 'Not sent: ' || f.send_error
                WHEN f.status = 'superseded' AND n.label IS NOT NULL THEN 'Sent again as ' || n.label
                WHEN p.label IS NOT NULL THEN 'Sent again; replaces ' || p.label END AS "note"
    FROM wa_followup f
    JOIN wa_followup_type t ON t.code = f.type
    LEFT JOIN wa_followup n ON n.id = f.superseded_by
    LEFT JOIN wa_followup p ON p.id = f.supersedes) t`,
  columns: [
    { key: "id", label: "Id", kind: "text", hidden: true },
    { key: "no", label: "Running no.", kind: "number", format: "int", hidden: true },
    { key: "number", label: "Number", kind: "text", copy: true },
    { key: "type", label: "Type", kind: "text" },
    { key: "subject", label: "Subject", kind: "text", wrap: true },
    { key: "message", label: "Message", kind: "text", wrap: true },
    { key: "sentAt", label: "Sent at", kind: "time" },
    { key: "status", label: "Status", kind: "text", tones: { "Not sent yet": "neutral", Waiting: "warning", Replied: "good", Superseded: "neutral" } },
    { key: "reply", label: "Reply", kind: "text", wrap: true },
    { key: "repliedAt", label: "Replied at", kind: "text" },
    { key: "instruction", label: "Instruction", kind: "text", wrap: true },
    { key: "to", label: "Sent to", kind: "text", format: "phone" },
    { key: "note", label: "Note", kind: "text", wrap: true },
  ],
  defaultOrder: Prisma.sql`"no" DESC`,
  defaultSort: { key: "number", dir: "desc" },
  tiebreak: Prisma.sql`"no" DESC`,
  defaultSize: 50,
};

// Follow-up types (Puja, 21-Dec-26): the registry. Puja's instruction, who to forward to and "sent again every N days" are edited in the cells (admins).
const WHATSAPP_TYPES: SqlTableDef = {
  name: "emails-whatsapp-types",
  title: "Follow-up types",
  roles: ROLES,
  source: () => Prisma.sql`(
    SELECT t.code AS id, t.label, t.description, t.resend_every_days::text AS "resendDays", t.forward_to AS "forwardTo", t.instruction, t.sort,
           (SELECT count(*)::int FROM wa_followup f WHERE f.type = t.code AND f.status IN ('queued', 'waiting')) AS "open",
           (SELECT count(*)::int FROM wa_followup f WHERE f.type = t.code) AS "total",
           to_char(t.updated_at AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH24:MI') AS "updated", t.updated_by AS "updatedBy"
    FROM wa_followup_type t) t`,
  columns: [
    { key: "id", label: "Code", kind: "text", hidden: true },
    { key: "label", label: "Type", kind: "text" },
    { key: "description", label: "What it is", kind: "text", wrap: true },
    { key: "instruction", label: "Puja's instruction", kind: "text", wrap: true, editText: "multiline" },
    { key: "resendDays", label: "Sent again every (days)", kind: "text", editText: true },
    { key: "forwardTo", label: "Forward to", kind: "text", editText: true },
    { key: "open", label: "Open", kind: "number", format: "int" },
    { key: "total", label: "All records", kind: "number", format: "int" },
    { key: "updated", label: "Last changed", kind: "text" },
    { key: "updatedBy", label: "Changed by", kind: "text" },
  ],
  defaultOrder: Prisma.sql`"sort" ASC`,
  defaultSort: null,
  tiebreak: Prisma.sql`"id" ASC`,
  defaultSize: 25,
};

// The WhatsApp log (Puja, 21-Dec-26): what the AI team sent to Puja's WhatsApp (reminders, queries for clarification), what she answered and what others sent to her number (user, "rakhne hain"),
// read from the WhatsApp log (lib/tender/whatsapp-log.ts) that Evolution's sends and replies fill. A sent message is "Replied" once a message from
// Puja comes after it; the reply shown is the first one after it (the log keeps no link from a reply to one message), and "Waiting for reply" until then.
const WHATSAPP_TASKS: SqlTableDef = {
  name: "emails-whatsapp",
  title: "WhatsApp log",
  roles: ROLES,
  source: () => {
    const tail = pujaPhone().replace(/\D/g, "").slice(-10);
    return Prisma.sql`(
      SELECT w.id::text AS id, to_char(w.at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, w.at,
             CASE WHEN w.result = ${TO_PUJA} THEN 'Others to Puja' WHEN w.direction = 'sent' THEN 'AI team to Puja' ELSE 'Puja to AI team' END AS direction, w.person, w.phone,
             CASE WHEN w.result = ${TO_PUJA} THEN 'Message to Puja'
                  WHEN w.direction = 'received' THEN 'Reply'
                  WHEN w.text LIKE '*ESCALATED%' THEN 'Follow-up, escalated'
                  WHEN w.text LIKE '*Follow-up needed:%' THEN 'Follow-up'
                  ELSE 'Message' END AS task,
             w.text,
             CASE WHEN w.direction = 'received' THEN NULL WHEN r.id IS NULL THEN 'Waiting for reply' ELSE 'Replied' END AS status,
             r.text AS reply, to_char(r.at AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH24:MI') AS "repliedAt",
             CASE WHEN w.ok THEN 'OK' ELSE 'Failed' END AS ok, w.result
      FROM whatsapp_log w
      LEFT JOIN LATERAL (
        SELECT x.id, x.text, x.at FROM whatsapp_log x
         WHERE w.direction = 'sent' AND x.direction = 'received' AND x.at > w.at AND right(regexp_replace(x.phone, '\\D', '', 'g'), 10) = ${tail}
         ORDER BY x.at LIMIT 1) r ON true
      WHERE right(regexp_replace(w.phone, '\\D', '', 'g'), 10) = ${tail} OR w.result = ${TO_PUJA}) t`;
  },
  columns: [
    { key: "id", label: "Id", kind: "text", hidden: true },
    { key: "day", label: "Day", kind: "day" },
    { key: "at", label: "When", kind: "time" },
    { key: "direction", label: "Direction", kind: "text", tones: { "AI team to Puja": "neutral", "Puja to AI team": "accent", "Others to Puja": "warning" } },
    { key: "person", label: "Person", kind: "text" },
    { key: "phone", label: "Phone", kind: "text", format: "phone" },
    { key: "task", label: "Task", kind: "text" },
    { key: "text", label: "Message", kind: "text", wrap: true },
    { key: "status", label: "Status", kind: "text", tones: { "Waiting for reply": "warning", Replied: "good" } },
    { key: "reply", label: "Puja's reply", kind: "text", wrap: true },
    { key: "repliedAt", label: "Replied at", kind: "text" },
    { key: "ok", label: "OK / failed", kind: "text", tones: { OK: "good", Failed: "critical" } },
    { key: "result", label: "What happened", kind: "text", wrap: true },
  ],
  defaultOrder: Prisma.sql`"at" DESC`,
  defaultSort: { key: "at", dir: "desc" },
  tiebreak: Prisma.sql`"id" DESC`,
  defaultSize: 50,
};

export const EMAILS_REVIEW_TABLES = {
  "emails-whatsapp-tasks": WHATSAPP_RECORDS,
  "emails-whatsapp-types": WHATSAPP_TYPES,
  "emails-whatsapp": WHATSAPP_TASKS,
  "emails-open": mails("emails-open", "Mails that need action", "open"),
  "emails-forwarded": mails("emails-forwarded", "Forwarded mails", "forwarded"),
  "emails-all": mails("emails-all", "All logged mails", "all"),
  "emails-documents": DOCUMENTS,
};
