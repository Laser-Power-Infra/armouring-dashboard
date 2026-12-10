-- Users, roles and a usage log (user, 10-Dec-26 item 2; draft – MD Sir to confirm). Additive only: a wider role list
-- (lib/access/roles.ts; every earlier role kept) and one new table.
ALTER TABLE "users" DROP CONSTRAINT "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('viewer', 'plant', 'admin', 'planner', 'operator', 'inspection', 'director', 'costing', 'quotation', 'technical', 'tender', 'enquiry', 'it'));

CREATE TABLE "usage_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT,
    "email" TEXT,
    "who" TEXT NOT NULL,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('login', 'view', 'edit')),
    "screen" TEXT NOT NULL,
    "what" TEXT,
    "field" TEXT,
    "old_value" TEXT,
    "new_value" TEXT,
    CONSTRAINT "usage_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "usage_log_at_idx" ON "usage_log"("at");
CREATE INDEX "usage_log_email_at_idx" ON "usage_log"("email", "at");
CREATE INDEX "usage_log_kind_at_idx" ON "usage_log"("kind", "at");
