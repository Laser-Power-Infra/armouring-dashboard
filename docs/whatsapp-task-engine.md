# WhatsApp task engine (Puja, 21-Dec-26)

Branch `whatsapp-task-engine`. The AI team number sends reminders and clarification queries to Puja's number (918820044755) through
RabbitMQ and the notification-service (Evolution API). Nothing uses WhatsApp Web and nothing goes to the "message yourself" chat.

## Rules the engine keeps

1. One query / message / suggestion is one record, one number and one WhatsApp message. Messages are never combined.
   The message starts with its own number: `No. L-0001` (L = this Laser app; the GMD app uses G, the Ceebuild app C: `WA_TASK_PREFIX`).
   Numbers come from the Postgres sequence `wa_followup_no_seq`, so a number is never handed out twice.
2. Every record has a type (table `wa_followup_type`, the "Follow-up types" tab). Puja's instruction, "forward to" and
   "sent again every N days" are stored against the type and edited in the cells of that tab (admins).
3. A type with "sent again every N days" (HR reply pending: 1) is sent again as a fresh message with a NEW number; the old record is
   marked Superseded and links to the new one (and back). The count is in India days. Other types follow their own instruction.
4. A reply is matched by the number at the start ("L-0012 approve", "l12 ok", "No. L-0012") or by the quoted message. Only the number the
   record was sent to can answer it. Her words and the time are kept on the record. A second message to the same record is added under
   the first. An answer to an old number of a record that was sent again also closes the newest one.
5. Status: Waiting (sent, no reply), Replied, Superseded. "Not sent yet" is a record the next job run sends.

## Parts

| Part | Where |
| --- | --- |
| Tables, sequence, seeded types | `prisma/migrations/20261221100000_whatsapp_task_engine`, `prisma/schema.prisma` |
| Numbering, record, send, resend, reply matching, type registry | `lib/whatsapp-tasks/engine.ts` |
| Dry run and real run | `lib/whatsapp-tasks/run.ts` |
| Inbox-review mails (read only) | `lib/whatsapp-tasks/inbox-review.ts`, `inbox-gmail.ts` |
| Job | `GET / POST /api/jobs/whatsapp-tasks` (Bearer `JOB_SECRET`; connector switch `whatsapp-tasks`) |
| Records from other tasks | `POST / GET /api/whatsapp-tasks/records` (Bearer `JOB_SECRET`) |
| Reply hook | `handleReply` in `lib/tender/followup.ts` calls `recordTaskReply` first; `Inbound.quoted` carries the quoted text |
| Tab | Emails review: WhatsApp Tasks, Follow-up types, WhatsApp log (the old raw log, with messages others send to Puja's number) |

Settings: `RABBITMQ_URL` (already used), `FOLLOWUP_ESCALATE_TO` (Puja's number, default 918820044755), `WHATSAPP_SENDER_NUMBER`
(the AI team number, default 917044233151; a record is never addressed to it), `INBOX_REVIEW_MAILBOX` (one Laser address; unset = the inbox
step is off), `INBOX_REVIEW_QUERY` (default `in:inbox label:N8N-REVIEW`), `WA_TASK_PREFIX` (default L).

Job schedule: the office scheduler calls POST, for example every 30 minutes from 9 am to 7 pm. The first run of an India day sends the daily
HR resend. The job reads the reply queue first, so an answered record is not sent again. It does not overlap the 20-minute enquiry follow-up
only if the two are given different minutes (both read the same reply queue; whichever reads a message handles it, task replies included).

## Records from other tasks

```
POST /api/whatsapp-tasks/records   { "type": "costing_review", "subject": "UIC - Arpan: 11 kV cable, party X", "body": "Original 412/kg, suggested 415/kg ...", "sourceKey": "uic:<costing ref>" }
GET  /api/whatsapp-tasks/records?type=costing_review&status=replied
```

The POST makes one queued record (one number); the next job run sends it as its own message. The same type and sourceKey while one is open
returns the open one. `phone` may name another person; only that number can answer. The GET gives Claude (or any task) Puja's replies.

## What moves into the app, what stays with Claude

| Claude scheduled task | Verdict |
| --- | --- |
| Laser inbox - review queries to Puja on WhatsApp | The asking part moves: the job reads the mails labelled N8N-REVIEW (Gmail read-only, the app's service account), skips CVs, aggregator notices, the workflow's own mails and threads Puja already answered, and sends one numbered message per mail, urgent first. Her answer is saved on the record. Stays with Claude: acting on her answer (forward, reply, label, archive: the app's Gmail access is read-only and the choice needs judgment), and clearing mails by rule (needs Gmail write access). |
| UIC - review Arpan's costings | Stays with Claude: it reads Arpan's chat on Puja's own WhatsApp (text, images, videos), the UIC cost sheet (weight per km) and his earlier costings for that party, and judges the rate. The app has none of these. Moves: the "draft waiting for GO AHEAD" list. Claude posts each draft as a record (type `costing_review`); the app sends it to Puja as its own numbered message and keeps her "L-0012 GO AHEAD" or "wait". Claude reads the replies with GET and still sends the approved text to Arpan from Puja's own WhatsApp (the AI team number cannot speak as Puja). This replaces the Send Log sheet, the GO AHEAD column and the self-chat summary. |
| laser costing (follow-ups to Soumyashree / Soumitra) | Stays with Claude: the costing flow (Smartsheet form, item proposals, CLAUDE COSTINGS sheet, BOM matching) and the decision which items are unclear. The app does not store "unclear item" anywhere I could find, so no data source is guessed. Moves: Claude posts each question as a record (type `costing_followup`, `phone` = that person); one message per question; only that person's number can answer it. |
| Client industry-update WhatsApp draft | Stays with Claude: writing the update needs current industry content, and the broadcast lists (Domestic, Government, International) exist only on Puja's own WhatsApp; the AI team number has none. Moves: the draft goes to Puja as a numbered record (type `industry_update`) instead of the self-chat, and her "L-0020 approve" is kept; Claude reads it with GET and then posts to the next broadcast list. |

## Trial checklist (office network; not run from here)

The unit tests (`tests/whatsapp-tasks`) cover numbering, one message per record, reply matching, the daily resend, the registry, the inbox step
and the tab's tables on a real Postgres (PGlite). RabbitMQ, the production database and WhatsApp were not reachable from the build machine.

1. On a copy of the database (or Neon branch) run the migration `20261221100000_whatsapp_task_engine`. Check the tab Emails review > Follow-up types shows 7 types.
2. Set `JOB_SECRET`, `RABBITMQ_URL`; for the inbox step also `INBOX_REVIEW_MAILBOX` (domain-wide delegation must cover that mailbox, see `docs/enquiry-mailbox-setup.md`).
3. Dry run: `curl -H "Authorization: Bearer $JOB_SECRET" https://<app>/api/jobs/whatsapp-tasks`. Expect `sent: 0` and a `preview` list: one entry per number, each text starting `No. L-....`. Check no entry holds two numbers.
4. Make one test record: `POST /api/whatsapp-tasks/records` with type `suggestion`, subject "Trial", body "Please reply L-xxxx ok". Repeat the dry run: it is listed as `queued`.
5. Real run: `curl -X POST -H "Authorization: Bearer $JOB_SECRET" https://<app>/api/jobs/whatsapp-tasks`. Puja's phone must show ONE message from the AI team number, starting `No. L-0001`. Nothing appears in her "message yourself" chat.
6. The tab shows the row as Waiting with the sent time. Puja replies `L-0001 ok` in that chat. Run the job again (it reads the reply queue). The row shows Replied, her text and the time. Also try a reply that quotes the message without typing the number.
7. HR resend: make a record of type `hr_reply_pending` with a sourceKey and send it. The next India day the job must send a NEW message with a new number saying "Reminder 1 ..." and the old row must show Superseded, "Sent again as L-....". After Puja answers, no further message goes out.
8. Inbox step: label one test mail N8N-REVIEW. The dry run lists it as `new inbox mail`; a real run sends one message for it. A second run sends nothing for it. Answer it by number and check the reply is kept.
9. Edit the instruction of one type in the Follow-up types tab; reload and check it shows in the WhatsApp Tasks rows of that type.
10. Switch the connector `whatsapp-tasks` off on the Connectors page and check POST answers "switched off".
11. Only after steps 1 to 10 pass: ask Claude to compare one day's Claude-sent queries with the app's, then switch the matching Claude scheduled task off by hand.

## Open questions for Puja

- Her instruction for each type (Inbox query, Costing review, Suggestion, Show-cause alert ...): the Follow-up types tab shows "Not recorded yet" until she writes it.
- Should unanswered Inbox queries be sent again (the Claude task reminded once after 24 hours), and should HR be skipped on Sundays and holidays?
- Where do HR reply-pending items come from (CANDIDATE PROFILES sheet, Sudipta's replies, HR mails)? No source in the app, so they are made through the records API.
- A message from Puja with no number and no quote: kept in the WhatsApp log only, not attached to any record. Should the AI team ask her for the number?
- The approved UIC reply to Arpan: may it go from the AI team number, or must it stay on her own WhatsApp?
