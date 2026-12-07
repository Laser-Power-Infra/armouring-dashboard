-- Factory part, phase 1c: the sales chain of each ordered item (enquiry → quotation → PO → contract → MC → production
-- order → inspection offer → inspection), copied read-only from the ERP through the SFG Data API.
-- Additive only: seven new tables. No existing table, column or row is changed or removed.
CREATE TABLE "sales_contract_lines" (
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "contract_date" DATE,
    "acc_code" TEXT,
    "party" TEXT,
    "po_no" TEXT,
    "po_date" DATE,
    "enquiry_no" TEXT,
    "enquiry_date" DATE,
    "quotation_no" TEXT,
    "quotation_date" DATE,
    "tender_no" TEXT,
    "owner" TEXT,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT,
    "um" TEXT,
    "qty_ordered" DOUBLE PRECISION NOT NULL,
    "qty_offered" DOUBLE PRECISION NOT NULL,
    "qty_inspected" DOUBLE PRECISION NOT NULL,
    "qty_di" DOUBLE PRECISION NOT NULL,
    "qty_billed" DOUBLE PRECISION NOT NULL,
    "rate" DOUBLE PRECISION,
    "rate_type" TEXT,
    "pv_type" TEXT,
    "pv_days" INTEGER,
    "pv_base_date" TEXT,
    "pv_circular" TEXT,
    "pv_rate_basis" TEXT,
    "delivery_terms" TEXT,
    "plan_schedule" TEXT,
    "valid_upto" DATE,
    "ld" TEXT,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_contract_lines_pkey" PRIMARY KEY ("contract_no", "slno")
);
CREATE INDEX "sales_contract_lines_po_no_idx" ON "sales_contract_lines"("po_no");
CREATE INDEX "sales_contract_lines_item_code_idx" ON "sales_contract_lines"("item_code");

CREATE TABLE "sales_mc_lines" (
    "mc_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "contract_no" TEXT,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT,
    "qty" DOUBLE PRECISION NOT NULL,
    "qty_offered" DOUBLE PRECISION NOT NULL,
    "qty_inspected" DOUBLE PRECISION NOT NULL,
    "qty_di" DOUBLE PRECISION NOT NULL,
    "qty_billed" DOUBLE PRECISION NOT NULL,
    "stock" DOUBLE PRECISION NOT NULL,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_mc_lines_pkey" PRIMARY KEY ("mc_no", "slno")
);
CREATE INDEX "sales_mc_lines_contract_no_idx" ON "sales_mc_lines"("contract_no");

CREATE TABLE "sales_prod_orders" (
    "prod_order" TEXT NOT NULL,
    "mc_no" TEXT NOT NULL,
    "contract_no" TEXT NOT NULL,
    "fg_item_code" TEXT NOT NULL,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_prod_orders_pkey" PRIMARY KEY ("prod_order", "mc_no", "contract_no", "fg_item_code")
);
CREATE INDEX "sales_prod_orders_contract_no_fg_item_code_idx" ON "sales_prod_orders"("contract_no", "fg_item_code");

CREATE TABLE "sales_offers" (
    "offer_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "offer_date" DATE,
    "propose_date" DATE,
    "mc_no" TEXT,
    "contract_no" TEXT,
    "contract_slno" INTEGER,
    "item_code" TEXT NOT NULL,
    "qty_offered" DOUBLE PRECISION NOT NULL,
    "qty_inspected" DOUBLE PRECISION NOT NULL,
    "qty_balance" DOUBLE PRECISION NOT NULL,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_offers_pkey" PRIMARY KEY ("offer_no", "slno")
);
CREATE INDEX "sales_offers_contract_no_contract_slno_idx" ON "sales_offers"("contract_no", "contract_slno");

CREATE TABLE "sales_offer_requests" (
    "req_id" TEXT NOT NULL,
    "mc_no" TEXT NOT NULL,
    "mc_slno" INTEGER NOT NULL,
    "item_code" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "propose_date" DATE,
    "requested_by" TEXT,
    "requested_at" TIMESTAMPTZ,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_offer_requests_pkey" PRIMARY KEY ("req_id")
);
CREATE INDEX "sales_offer_requests_mc_no_idx" ON "sales_offer_requests"("mc_no");

CREATE TABLE "sales_inspections" (
    "inspection_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "inspection_date" DATE,
    "offer_no" TEXT,
    "mc_no" TEXT,
    "item_code" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "qty_di_pending" DOUBLE PRECISION NOT NULL,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sales_inspections_pkey" PRIMARY KEY ("inspection_no", "slno")
);
CREATE INDEX "sales_inspections_mc_no_idx" ON "sales_inspections"("mc_no");

CREATE TABLE "sales_sync_runs" (
    "id" SERIAL NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "rows" JSONB,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    CONSTRAINT "sales_sync_runs_pkey" PRIMARY KEY ("id")
);
