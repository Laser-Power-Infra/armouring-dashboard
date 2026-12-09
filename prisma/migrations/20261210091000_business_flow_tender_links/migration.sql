-- Business Flow – tender dashboard links (baseline (1), "Tender dashboard (Stage 0)"): docket no. → Stage 1,
-- contract no. / LOI-PO no. → Stage 3, and its figures. Additive only (new nullable / defaulted columns on flow_tenders).
ALTER TABLE "flow_tenders" ADD COLUMN "docket_no" TEXT,
ADD COLUMN "contract_no" TEXT,
ADD COLUMN "loi_po_no" TEXT,
ADD COLUMN "our_value" DOUBLE PRECISION,
ADD COLUMN "diff_pct" DOUBLE PRECISION,
ADD COLUMN "location" TEXT,
ADD COLUMN "value" DOUBLE PRECISION,
ADD COLUMN "deadline" TEXT,
ADD COLUMN "next_action" TEXT,
ADD COLUMN "extra" JSONB,
ADD COLUMN "in_erp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "in_dashboard" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "flow_tenders_docket_no_idx" ON "flow_tenders"("docket_no");
CREATE INDEX "flow_tenders_contract_no_idx" ON "flow_tenders"("contract_no");
