-- Business Flow – Phase A (Stage 0 Tender → 3 Sales Contract), company-level. Additive only: new tables, no change to existing ones.
-- Baseline: docs/Business Flow Dashboard – Baseline Configuration.md (MD, 09-Dec-26).

-- CreateTable
CREATE TABLE "flow_tenders" (
    "tender_vrno" TEXT NOT NULL,
    "tender_ref_no" TEXT,
    "vr_date" TEXT,
    "utility" TEXT,
    "customer" TEXT,
    "description" TEXT,
    "tender_type" TEXT,
    "due_date" TEXT,
    "bid_submitted" TEXT,
    "min_qtn_lakh" DOUBLE PRECISION,
    "max_qtn_lakh" DOUBLE PRECISION,
    "ai_relevance" TEXT,
    "approvals" JSONB,
    "assigned_to" TEXT,
    "participation" TEXT,
    "participation_reason" TEXT,
    "result" JSONB,
    "emd" JSONB,
    "won" BOOLEAN,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_tenders_pkey" PRIMARY KEY ("tender_vrno")
);

-- CreateTable
CREATE TABLE "flow_enquiries" (
    "docket_no" TEXT NOT NULL,
    "enquiry_date" TEXT,
    "party" TEXT,
    "utility" TEXT,
    "quotation_no" TEXT,
    "contract_no" TEXT,
    "lost_or_scope" TEXT,
    "quotation_date" TEXT,
    "account_holder" TEXT,
    "allocated_to" TEXT,
    "status" TEXT,
    "email_id" TEXT,
    "email_subject" TEXT,
    "contact_no" TEXT,
    "reverse_auction" BOOLEAN,
    "cva_value" DOUBLE PRECISION,
    "type" TEXT,
    "item" TEXT,
    "tender_qty" DOUBLE PRECISION,
    "price_basis" TEXT,
    "al_rate" DOUBLE PRECISION,
    "cu_rate" DOUBLE PRECISION,
    "tender_ref_no" TEXT,
    "source" TEXT NOT NULL,
    "needs_human" BOOLEAN NOT NULL DEFAULT false,
    "needs_human_why" TEXT,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_enquiries_pkey" PRIMARY KEY ("docket_no")
);

-- CreateTable
CREATE TABLE "flow_quotation_lines" (
    "quotation_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "quotation_date" TEXT,
    "tender_vrno" TEXT,
    "enquiry_no" TEXT,
    "enquiry_slno" INTEGER,
    "acc_code" TEXT,
    "client" TEXT,
    "project_name" TEXT,
    "item_code" TEXT,
    "item_name" TEXT,
    "um" TEXT,
    "qty" DOUBLE PRECISION,
    "value" DOUBLE PRECISION,
    "rate" DOUBLE PRECISION,
    "staff_code" TEXT,
    "closed" TEXT,
    "contract_no" TEXT,
    "contract_qty" DOUBLE PRECISION,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_quotation_lines_pkey" PRIMARY KEY ("quotation_no","slno")
);

-- CreateTable
CREATE TABLE "flow_contract_lines" (
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "contract_date" TEXT,
    "customer_code" TEXT,
    "item_code" TEXT,
    "item_name" TEXT,
    "party_order_no" TEXT,
    "party_order_date" TEXT,
    "quotation_no" TEXT,
    "quotation_slno" INTEGER,
    "tender_vrno" TEXT,
    "um" TEXT,
    "rate" DOUBLE PRECISION,
    "contract_qty" DOUBLE PRECISION,
    "cancelled_qty" DOUBLE PRECISION,
    "invoice_qty" DOUBLE PRECISION,
    "mfg_clearance_qty" DOUBLE PRECISION,
    "balance" DOUBLE PRECISION,
    "value" DOUBLE PRECISION,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_contract_lines_pkey" PRIMARY KEY ("contract_no","slno")
);

-- CreateTable
CREATE TABLE "flow_contract_plans" (
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "item_code" TEXT,
    "tender_cost" DOUBLE PRECISION,
    "working_cost" DOUBLE PRECISION,
    "tender_va_pct" DOUBLE PRECISION,
    "working_va_pct" DOUBLE PRECISION,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_contract_plans_pkey" PRIMARY KEY ("contract_no","slno")
);

-- CreateTable
CREATE TABLE "flow_staff" (
    "staff_code" TEXT NOT NULL,
    "name" TEXT,
    "department" TEXT,
    "designation" TEXT,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_staff_pkey" PRIMARY KEY ("staff_code")
);

-- CreateTable
CREATE TABLE "flow_mail_trail" (
    "mail_key" TEXT NOT NULL,
    "order_key" TEXT NOT NULL,
    "key_type" TEXT NOT NULL,
    "mail_date" TEXT,
    "subject" TEXT,
    "sender" TEXT,
    "doc_type" TEXT,
    "link" TEXT,
    "source" TEXT,
    "pulled_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_mail_trail_pkey" PRIMARY KEY ("mail_key")
);

-- CreateTable
CREATE TABLE "flow_sync_runs" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "rows" INTEGER,
    "added" INTEGER,
    "changed" INTEGER,
    "gone" INTEGER,
    "problem" TEXT,

    CONSTRAINT "flow_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flow_change_log" (
    "id" SERIAL NOT NULL,
    "who" TEXT NOT NULL,
    "changed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "table_name" TEXT NOT NULL,
    "row_key" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "why" TEXT,

    CONSTRAINT "flow_change_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flow_stage_limits" (
    "stage_no" INTEGER NOT NULL,
    "stage_name" TEXT NOT NULL,
    "standard_days" DOUBLE PRECISION,
    "owner" TEXT,
    "backup_owner" TEXT,
    "hod" TEXT,
    "escalate_to" TEXT,
    "set_by" TEXT,
    "set_on" TIMESTAMPTZ,

    CONSTRAINT "flow_stage_limits_pkey" PRIMARY KEY ("stage_no")
);

-- CreateIndex
CREATE INDEX "flow_tenders_tender_ref_no_idx" ON "flow_tenders"("tender_ref_no");

-- CreateIndex
CREATE INDEX "flow_tenders_vr_date_idx" ON "flow_tenders"("vr_date");

-- CreateIndex
CREATE INDEX "flow_enquiries_quotation_no_idx" ON "flow_enquiries"("quotation_no");

-- CreateIndex
CREATE INDEX "flow_enquiries_contract_no_idx" ON "flow_enquiries"("contract_no");

-- CreateIndex
CREATE INDEX "flow_enquiries_tender_ref_no_idx" ON "flow_enquiries"("tender_ref_no");

-- CreateIndex
CREATE INDEX "flow_enquiries_enquiry_date_idx" ON "flow_enquiries"("enquiry_date");

-- CreateIndex
CREATE INDEX "flow_quotation_lines_tender_vrno_idx" ON "flow_quotation_lines"("tender_vrno");

-- CreateIndex
CREATE INDEX "flow_quotation_lines_contract_no_idx" ON "flow_quotation_lines"("contract_no");

-- CreateIndex
CREATE INDEX "flow_quotation_lines_quotation_date_idx" ON "flow_quotation_lines"("quotation_date");

-- CreateIndex
CREATE INDEX "flow_contract_lines_quotation_no_idx" ON "flow_contract_lines"("quotation_no");

-- CreateIndex
CREATE INDEX "flow_contract_lines_tender_vrno_idx" ON "flow_contract_lines"("tender_vrno");

-- CreateIndex
CREATE INDEX "flow_contract_lines_party_order_no_idx" ON "flow_contract_lines"("party_order_no");

-- CreateIndex
CREATE INDEX "flow_contract_lines_contract_date_idx" ON "flow_contract_lines"("contract_date");

-- CreateIndex
CREATE INDEX "flow_mail_trail_order_key_idx" ON "flow_mail_trail"("order_key");

-- CreateIndex
CREATE INDEX "flow_sync_runs_source_id_idx" ON "flow_sync_runs"("source", "id");

-- CreateIndex
CREATE INDEX "flow_change_log_table_name_row_key_idx" ON "flow_change_log"("table_name", "row_key");

-- CreateIndex
CREATE INDEX "flow_change_log_changed_at_idx" ON "flow_change_log"("changed_at");


-- Allowed values (no enums in this schema).
ALTER TABLE "flow_enquiries" ADD CONSTRAINT "flow_enquiries_source_check" CHECK ("source" IN ('terminal', 'mail'));
ALTER TABLE "flow_tenders" ADD CONSTRAINT "flow_tenders_participation_check" CHECK ("participation" IS NULL OR "participation" IN ('Pre', 'Post', 'Not participated'));
ALTER TABLE "flow_mail_trail" ADD CONSTRAINT "flow_mail_trail_key_type_check" CHECK ("key_type" IN ('contract', 'mc', 'prod_order', 'quotation', 'docket', 'tender'));
ALTER TABLE "flow_stage_limits" ADD CONSTRAINT "flow_stage_limits_stage_no_check" CHECK ("stage_no" BETWEEN 0 AND 16);
ALTER TABLE "flow_stage_limits" ADD CONSTRAINT "flow_stage_limits_standard_days_check" CHECK ("standard_days" IS NULL OR "standard_days" > 0);

-- Stage 0 Tender + the 16 baseline stages. Standard time, owners, HOD and escalation are open decisions: NULL = "MD to give".
INSERT INTO "flow_stage_limits" ("stage_no", "stage_name") VALUES
  (0, 'Tender'),
  (1, 'Enquiry'),
  (2, 'Quotation'),
  (3, 'Sales Contract'),
  (4, 'MC'),
  (5, 'Production Order'),
  (6, 'Production Planning'),
  (7, 'Production Tracking'),
  (8, 'Inspection Offer'),
  (9, 'Inspection Nomination'),
  (10, 'Inspection Entry'),
  (11, 'NABL Reports'),
  (12, 'DI'),
  (13, 'DI Entry'),
  (14, 'Financial Clearance'),
  (15, 'Invoice'),
  (16, 'Payment Follow-up');
