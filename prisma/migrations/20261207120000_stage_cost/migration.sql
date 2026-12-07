-- FIFO layers and outflows of RM, stage costs fixed at stage start, and the FO freight rate on invoice lines. Additive.
CREATE TABLE "rm_layers" (
    "item_code" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "seq" INTEGER NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "rm_layers_pkey" PRIMARY KEY ("item_code", "seq")
);
CREATE TABLE "rm_out" (
    "item_code" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "rm_out_pkey" PRIMARY KEY ("item_code", "day")
);
CREATE TABLE "stage_costs" (
    "prod_order" TEXT NOT NULL,
    "sfg_code" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "sfg_bom" TEXT,
    "started_on" DATE NOT NULL,
    "started_from" TEXT NOT NULL CHECK ("started_from" IN ('done_change', 'commitment', 'first_seen')),
    "per_unit" DOUBLE PRECISION NOT NULL,
    "materials" JSONB NOT NULL,
    "fixed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stage_costs_pkey" PRIMARY KEY ("prod_order", "sfg_code")
);
ALTER TABLE "sale_bill_lines" ADD COLUMN "freight_rate" DOUBLE PRECISION;
ALTER TABLE "sale_bill_lines" ADD COLUMN "freight_basis" TEXT;
