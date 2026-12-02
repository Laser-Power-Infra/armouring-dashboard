-- Deepak 01-Dec-26, Part 3: every sync keeps the inputs it read, and SFG PD/Done edits keep their old value.
CREATE TABLE "source_snapshots" (
    "id" SERIAL NOT NULL,
    "taken_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "trigger" TEXT NOT NULL CHECK ("trigger" IN ('sync', 'card')),
    "sfg_pulled_at" TEXT,
    "fingerprint" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    CONSTRAINT "source_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "source_snapshots_taken_at_idx" ON "source_snapshots"("taken_at");

CREATE TABLE "sfg_input_changes" (
    "id" BIGSERIAL NOT NULL,
    "line_id" TEXT NOT NULL,
    "updated_at" TEXT,
    "updated_by" TEXT,
    "old_done" TEXT,
    "new_done" TEXT,
    "old_pd" TEXT,
    "new_pd" TEXT,
    "seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot_id" INTEGER NOT NULL,
    CONSTRAINT "sfg_input_changes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sfg_input_changes_line_id_idx" ON "sfg_input_changes"("line_id");

ALTER TABLE "card_issues" ADD COLUMN "snapshot_id" INTEGER;
