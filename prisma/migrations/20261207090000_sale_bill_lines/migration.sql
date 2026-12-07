-- Invoice lines with their FO and dispatch, copied from the sale bill sheet. Additive: one new table.
CREATE TABLE "sale_bill_lines" (
    "id" SERIAL NOT NULL,
    "bill_no" TEXT NOT NULL,
    "bill_date" DATE,
    "contract_no" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT,
    "um" TEXT,
    "qty" DOUBLE PRECISION,
    "amount" DOUBLE PRECISION,
    "po_no" TEXT,
    "fo_no" TEXT,
    "transporter" TEXT,
    "lr_no" TEXT,
    "lr_date" DATE,
    "truck_no" TEXT,
    "to_place" TEXT,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sale_bill_lines_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sale_bill_lines_contract_no_item_code_idx" ON "sale_bill_lines"("contract_no", "item_code");
CREATE INDEX "sale_bill_lines_fo_no_idx" ON "sale_bill_lines"("fo_no");
