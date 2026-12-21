-- WhatsApp task engine (Puja, 21-Dec-26): one query / message / suggestion = one numbered record = one WhatsApp message from the AI team
-- number to Puja's number. Numbers (No. L-0001) come from a sequence, so a number is never handed out twice. Every record has a type;
-- the type registry holds Puja's instruction for it (what to do with her reply, whether it is sent again every day, who to forward to).

CREATE TABLE "wa_followup_type" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "instruction" TEXT NOT NULL DEFAULT '',
    "resend_every_days" INTEGER,
    "forward_to" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 100,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "wa_followup_type_pkey" PRIMARY KEY ("code"),
    CONSTRAINT "wa_followup_type_resend_check" CHECK ("resend_every_days" IS NULL OR "resend_every_days" >= 1)
);

CREATE SEQUENCE "wa_followup_no_seq" AS BIGINT;

CREATE TABLE "wa_followup" (
    "id" BIGSERIAL NOT NULL,
    "no" BIGINT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "source_key" TEXT,
    "phone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),
    "message_id" TEXT,
    "send_error" TEXT,
    "reply_text" TEXT,
    "replied_at" TIMESTAMPTZ(6),
    "reply_message_id" TEXT,
    "supersedes" BIGINT,
    "superseded_by" BIGINT,
    CONSTRAINT "wa_followup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "wa_followup_status_check" CHECK ("status" IN ('queued', 'waiting', 'replied', 'superseded')),
    CONSTRAINT "wa_followup_type_fkey" FOREIGN KEY ("type") REFERENCES "wa_followup_type"("code"),
    CONSTRAINT "wa_followup_supersedes_fkey" FOREIGN KEY ("supersedes") REFERENCES "wa_followup"("id"),
    CONSTRAINT "wa_followup_superseded_by_fkey" FOREIGN KEY ("superseded_by") REFERENCES "wa_followup"("id")
);
CREATE UNIQUE INDEX "wa_followup_no_key" ON "wa_followup"("no");
CREATE UNIQUE INDEX "wa_followup_label_key" ON "wa_followup"("label");
CREATE UNIQUE INDEX "wa_followup_reply_message_id_key" ON "wa_followup"("reply_message_id");
CREATE INDEX "wa_followup_status_idx" ON "wa_followup"("status");
-- One open record per thing asked about: a second ask about the same mail or docket waits for the first to be answered.
CREATE UNIQUE INDEX "wa_followup_open_source_key" ON "wa_followup"("type", "source_key") WHERE "source_key" IS NOT NULL AND "status" IN ('queued', 'waiting');

INSERT INTO "wa_followup_type" ("code", "label", "description", "instruction", "resend_every_days", "forward_to", "sort") VALUES
 ('inbox_query', 'Inbox query', 'A Laser inbox mail the n8n triage could not decide (Gmail label N8N-REVIEW): one mail, one message', '', NULL, '', 10),
 ('hr_reply_pending', 'HR reply pending', 'An HR query or candidate item still waiting for Puja''s reply', 'Sent again every day as a new message with a new number until Puja replies; the older record is marked superseded and links to the new one.', 1, '', 20),
 ('costing_review', 'Costing review', 'A costing draft or reply waiting for Puja''s GO AHEAD (for example the UIC costings Arpan sends)', '', NULL, '', 30),
 ('costing_followup', 'Costing follow-up', 'A costing question for Soumyashree Samanta or Soumitra Dey (unclear item, consumption not available)', '', NULL, '', 40),
 ('suggestion', 'Suggestion', 'A suggestion from the AI team that needs Puja''s decision', '', NULL, '', 50),
 ('show_cause_alert', 'Show-cause alert', 'A new show-cause notice that needs Puja''s attention', '', NULL, '', 60),
 ('industry_update', 'Industry update draft', 'The daily client industry-update message waiting for Puja''s approval', '', NULL, '', 70);
