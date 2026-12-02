-- In-app assistant (concept v1, 02-Dec-26): roles that scope its answers, and a log of every question.
-- Additive only: one nullable column, a wider role list, one new table.
ALTER TABLE "users" ADD COLUMN "machine" TEXT;
ALTER TABLE "users" DROP CONSTRAINT "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('viewer', 'plant', 'admin', 'planner', 'operator', 'inspection'));

CREATE TABLE "assistant_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "issue_id" INTEGER,
    "machine" TEXT,
    "question" TEXT NOT NULL,
    "matched" TEXT,
    "view" TEXT CHECK ("view" IN ('issued', 'live', 'rule')),
    "source" TEXT NOT NULL CHECK ("source" IN ('text', 'voice', 'button')),
    "lang" TEXT,
    CONSTRAINT "assistant_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assistant_log_at_idx" ON "assistant_log"("at");
CREATE INDEX "assistant_log_user_id_source_at_idx" ON "assistant_log"("user_id", "source", "at");
