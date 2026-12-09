-- Business Flow – sources as AUTO-CONNECT reads them (10-Dec-26). Only the flow_* tables made by the two migrations
-- before this one change; no other table is touched.

-- Mail trail: the mapping's own key kinds (offer, DI, LOI/PO, party) and its file name / status / Drive link.
ALTER TABLE "flow_mail_trail" DROP CONSTRAINT "flow_mail_trail_key_type_check";
ALTER TABLE "flow_mail_trail" ADD CONSTRAINT "flow_mail_trail_key_type_check" CHECK ("key_type" IN ('contract', 'mc', 'prod_order', 'quotation', 'docket', 'tender', 'offer', 'di', 'party_order', 'party'));
ALTER TABLE "flow_mail_trail" ADD COLUMN "file_name" TEXT,
ADD COLUMN "status" TEXT,
ADD COLUMN "drive_link" TEXT;

-- Planned cost (Power BI CONT EX 2) is per contract + item, and TDR COST is the cost at today's RM rate (not a tender
-- cost): keyed and named accordingly. The table holds no rows yet.
ALTER TABLE "flow_contract_plans" DROP CONSTRAINT "flow_contract_plans_pkey";
ALTER TABLE "flow_contract_plans" ALTER COLUMN "slno" DROP NOT NULL;
ALTER TABLE "flow_contract_plans" ALTER COLUMN "item_code" SET NOT NULL;
ALTER TABLE "flow_contract_plans" ADD CONSTRAINT "flow_contract_plans_pkey" PRIMARY KEY ("contract_no", "item_code");
ALTER TABLE "flow_contract_plans" RENAME COLUMN "tender_cost" TO "today_rate_cost";
ALTER TABLE "flow_contract_plans" RENAME COLUMN "working_cost" TO "working_rate_cost";
ALTER TABLE "flow_contract_plans" RENAME COLUMN "tender_va_pct" TO "today_va_pct";
ALTER TABLE "flow_contract_plans" ADD COLUMN "sale_rate_inc_pv" DOUBLE PRECISION,
ADD COLUMN "pv_rate" DOUBLE PRECISION,
ADD COLUMN "source" TEXT;

-- RM rate in force per material and date range (SFG Data API date_wise_rm_rate).
CREATE TABLE "flow_rm_rates" (
    "item_code" TEXT NOT NULL,
    "from_date" TEXT NOT NULL,
    "to_date" TEXT,
    "rate" DOUBLE PRECISION,
    "item_name" TEXT,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_rm_rates_pkey" PRIMARY KEY ("item_code", "from_date")
);

-- Quotation-stage costing per enquiry item (CLAUDE COSTINGS, ITEM COSTING).
CREATE TABLE "flow_quoted_costs" (
    "item_id" TEXT NOT NULL,
    "docket" TEXT,
    "party" TEXT,
    "quotation_no" TEXT,
    "item_code" TEXT,
    "item_name" TEXT,
    "qty_km" DOUBLE PRECISION,
    "category" TEXT,
    "claude" JSONB,
    "touhid" JSONB,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_at" TIMESTAMPTZ,
    "gone_at" TIMESTAMPTZ,

    CONSTRAINT "flow_quoted_costs_pkey" PRIMARY KEY ("item_id")
);
CREATE INDEX "flow_quoted_costs_quotation_no_idx" ON "flow_quoted_costs"("quotation_no");
CREATE INDEX "flow_quoted_costs_docket_idx" ON "flow_quoted_costs"("docket");
