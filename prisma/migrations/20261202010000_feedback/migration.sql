-- Developer feedback (assistant concept v1 §6): any user reports a bug, change or feature; the MD approves before it
-- reaches the developer's backlog. Additive only.
CREATE TABLE "feedback" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('bug', 'change', 'feature')),
    "path" TEXT NOT NULL,
    "issue_id" INTEGER,
    "machine" TEXT,
    "text" TEXT NOT NULL,
    "expected" TEXT,
    "actual" TEXT,
    "needs_md" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'need_detail', 'rejected', 'merged', 'approved', 'in_progress', 'in_test', 'released')),
    "merged_into" INTEGER REFERENCES "feedback"("id"),
    "priority" TEXT CHECK ("priority" IN ('high', 'medium', 'low')),
    "target" DATE,
    "reason" TEXT,
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ,
    CONSTRAINT "feedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "feedback_status_idx" ON "feedback"("status");
CREATE INDEX "feedback_user_id_idx" ON "feedback"("user_id");
