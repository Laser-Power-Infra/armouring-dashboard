-- DI request mails go in the same table as MC mails: a topic, the offer and inspection nos named, and the two DI approvals.
ALTER TABLE "mc_mails" ADD COLUMN "topic" TEXT NOT NULL DEFAULT 'mc' CHECK ("topic" IN ('mc', 'di'));
ALTER TABLE "mc_mails" ADD COLUMN "offer_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "mc_mails" ADD COLUMN "inspection_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "mc_mails" DROP CONSTRAINT IF EXISTS "mc_mails_kind_check";
ALTER TABLE "mc_mails" ADD CONSTRAINT "mc_mails_kind_check" CHECK ("kind" IN ('request', 'approval', 'finance_approval', 'marketing_approval', 'mc_reply', 'other'));
CREATE INDEX "mc_mails_topic_idx" ON "mc_mails"("topic");
