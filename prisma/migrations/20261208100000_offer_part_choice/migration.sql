-- Offers to raise: per contract line, part offer acceptable (yes) or not (no). No row = decided by the contract's order value.
CREATE TABLE "offer_part_choices" (
    "contract_no" TEXT NOT NULL,
    "slno" INTEGER NOT NULL,
    "choice" TEXT NOT NULL CHECK ("choice" IN ('yes', 'no')),
    "set_by" TEXT NOT NULL,
    "set_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offer_part_choices_pkey" PRIMARY KEY ("contract_no", "slno")
);
