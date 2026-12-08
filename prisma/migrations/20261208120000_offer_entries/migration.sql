-- Offers to raise: inspection waived per contract line, and inspection offers raised from the app.
CREATE TABLE "offer_line_inspection" (
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "inspection" TEXT NOT NULL CHECK ("inspection" IN ('waived')),
    "set_by" TEXT NOT NULL,
    "set_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "offer_line_inspection_pkey" PRIMARY KEY ("contract_no", "slno")
);

CREATE TABLE "offer_entries" (
    "id" SERIAL NOT NULL,
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "mc_no" TEXT,
    "item_code" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL CHECK ("qty" > 0),
    "offer_date" DATE NOT NULL,
    "stock_from" TEXT NOT NULL CHECK ("stock_from" IN ('own', 'same item', 'same client', 'production')),
    "note" TEXT,
    "raised_by" TEXT NOT NULL,
    "raised_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ,
    "cancelled_by" TEXT,
    CONSTRAINT "offer_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "offer_entries_contract_no_slno_idx" ON "offer_entries"("contract_no", "slno");
