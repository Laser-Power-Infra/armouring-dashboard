-- KGP Production Card, the 8 cards (Developer Guides v1 of 26-Nov-26, section 2). Additive only: old cards read none of it.

-- CardJob (card_plan): structured columns of v5; the old text columns stay for the old Card 1.
ALTER TABLE "card_plan"
  ADD COLUMN "customer" TEXT,
  ADD COLUMN "cable" TEXT,
  ADD COLUMN "job_spec" TEXT,
  ADD COLUMN "change" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "feeds" JSONB NOT NULL DEFAULT '[]';

-- Not planned and to confirm as the 8 cards print them. Own tables: their rows are grouped differently from the old
-- card's card_not_planned / card_to_confirm, which the old card keeps reading unchanged.
CREATE TABLE "card5_not_planned" (
    "id" SERIAL NOT NULL,
    "issue_id" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "customer" TEXT NOT NULL,
    "orders" TEXT NOT NULL,
    "lot" TEXT NOT NULL,
    "reason_code" TEXT,
    "cr_qty" DOUBLE PRECISION,
    "sfg_qty" DOUBLE PRECISION,
    CONSTRAINT "card5_not_planned_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card5_not_planned_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "card_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "card5_not_planned_issue_id_seq_idx" ON "card5_not_planned"("issue_id", "seq");

CREATE TABLE "card5_to_confirm" (
    "id" SERIAL NOT NULL,
    "issue_id" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "machine" TEXT NOT NULL,
    "order_ref" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "value_used" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    CONSTRAINT "card5_to_confirm_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card5_to_confirm_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "card_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "card5_to_confirm_issue_id_seq_idx" ON "card5_to_confirm"("issue_id", "seq");

-- v5 rule tables, seeded from kgp_cards_v5_rules.json (R2) and replaced whole on each new version.
CREATE TABLE "c5_section" ("seq" INTEGER NOT NULL, "section" TEXT NOT NULL, "groups" TEXT[], "card_no" INTEGER NOT NULL, "file_key" TEXT NOT NULL, CONSTRAINT "c5_section_pkey" PRIMARY KEY ("seq"));
CREATE UNIQUE INDEX "c5_section_section_key" ON "c5_section"("section");
CREATE TABLE "c5_machine" ("seq" INTEGER NOT NULL, "machine" TEXT NOT NULL, "grp" TEXT NOT NULL, "section" TEXT NOT NULL, "shift" TEXT NOT NULL, "feed_from_if_no_jobs" TEXT[], CONSTRAINT "c5_machine_pkey" PRIMARY KEY ("seq"));
CREATE UNIQUE INDEX "c5_machine_machine_key" ON "c5_machine"("machine");
CREATE TABLE "c5_machine_rate" ("id" SERIAL NOT NULL, "machine" TEXT NOT NULL, "seq" INTEGER NOT NULL, "condition" TEXT NOT NULL, "value" TEXT NOT NULL, "unit" TEXT NOT NULL, CONSTRAINT "c5_machine_rate_pkey" PRIMARY KEY ("id"));
-- feedSources, actionLabels, pageLabels, loadStatus, cardFormat, colours and the file version, keyed "<kind>:<code>".
CREATE TABLE "c5_label" ("key" TEXT NOT NULL, "label" TEXT NOT NULL, CONSTRAINT "c5_label_pkey" PRIMARY KEY ("key"));
CREATE TABLE "c5_action_owner" ("action" TEXT NOT NULL, "who" TEXT NOT NULL, CONSTRAINT "c5_action_owner_pkey" PRIMARY KEY ("action"));
CREATE TABLE "c5_reason_code" ("code" TEXT NOT NULL, "label" TEXT NOT NULL, CONSTRAINT "c5_reason_code_pkey" PRIMARY KEY ("code"));
CREATE TABLE "c5_to_confirm" ("seq" INTEGER NOT NULL, "machine" TEXT NOT NULL, "order_ref" TEXT NOT NULL, "field" TEXT NOT NULL, "value_used" TEXT NOT NULL, "who" TEXT NOT NULL, CONSTRAINT "c5_to_confirm_pkey" PRIMARY KEY ("seq"));
CREATE TABLE "c5_order_reason" ("prod_order" TEXT NOT NULL, "reason_code" TEXT NOT NULL, "stages_text" TEXT, CONSTRAINT "c5_order_reason_pkey" PRIMARY KEY ("prod_order"));
