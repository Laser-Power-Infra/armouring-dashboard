-- Poly Park conductor machine rules (MD, 09-Dec-26), one row per approved version.
CREATE TABLE "conductor_rule_sets" (
    "version" INTEGER NOT NULL,
    "rules" JSONB NOT NULL,
    "tie_breaks" JSONB NOT NULL DEFAULT '[]',
    "open_points" JSONB NOT NULL DEFAULT '[]',
    "approved_on" DATE NOT NULL,
    "approved_by" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "saved_by" TEXT NOT NULL,
    "saved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conductor_rule_sets_pkey" PRIMARY KEY ("version")
);
