-- Card 1 developer guide v4 (26-Nov-26), section 2.

-- SFG order lines: raw SFG_LEVEL_4_NAME (19 / 37-wire rule) and when the line was pulled.
ALTER TABLE "kgp_order_lines"
  ADD COLUMN "sfg_level4" TEXT,
  ADD COLUMN "pulled_at" TIMESTAMPTZ;

-- Card issue: "Production Card No. n" replaces version / rev on the card; period end, rules version, slowest step.
ALTER TABLE "card_issues"
  ADD COLUMN "card_no" INTEGER,
  ADD COLUMN "period_end" DATE,
  ADD COLUMN "rules_version" INTEGER,
  ADD COLUMN "bottleneck" TEXT;
CREATE UNIQUE INDEX "card_issues_card_no_key" ON "card_issues"("card_no");

-- Card plan: ACSR drum line, materials for the raw-material tables, share of the machine day used.
ALTER TABLE "card_plan"
  ADD COLUMN "drum_note" TEXT,
  ADD COLUMN "materials" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "time_used" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "card_plan" DROP CONSTRAINT "card_plan_feed_status_check";
ALTER TABLE "card_plan" ADD CONSTRAINT "card_plan_feed_status_check" CHECK ("feed_status" IN ('ok', 'drum', 'wait', 'halt'));

CREATE TABLE "card_not_planned" (
    "id" SERIAL NOT NULL,
    "issue_id" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "order_text" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    CONSTRAINT "card_not_planned_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_not_planned_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "card_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "card_not_planned_issue_id_seq_idx" ON "card_not_planned"("issue_id", "seq");

CREATE TABLE "card_to_confirm" (
    "id" SERIAL NOT NULL,
    "issue_id" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    CONSTRAINT "card_to_confirm_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_to_confirm_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "card_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "card_to_confirm_issue_id_seq_idx" ON "card_to_confirm"("issue_id", "seq");

-- The MD's Card 1 rules (card1_rules_v4.json). Never edited in place: every change is a new version with who, when, why
-- and the values it changed, so every old value is kept.
CREATE TABLE "card1_rules" (
    "version" INTEGER NOT NULL,
    "rules" JSONB NOT NULL,
    "by" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "changes" JSONB NOT NULL DEFAULT '[]',
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "card1_rules_pkey" PRIMARY KEY ("version")
);
