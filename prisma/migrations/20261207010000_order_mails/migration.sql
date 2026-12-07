-- Factory part, phase 1b: order-copy mails and their backward links to production orders.
-- Additive only: two new tables and their indexes. No existing table, column or row is changed or removed.
CREATE TABLE "order_mails" (
    "id" SERIAL NOT NULL,
    "gmail_id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "attachments" JSONB NOT NULL,
    "fields" JSONB,
    "status" TEXT NOT NULL CHECK ("status" IN ('read', 'waiting', 'failed')),
    "error" TEXT,
    "cost_usd" DOUBLE PRECISION,
    "read_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_mails_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "order_mails_gmail_id_key" ON "order_mails"("gmail_id");
CREATE INDEX "order_mails_received_at_idx" ON "order_mails"("received_at");

CREATE TABLE "order_mail_links" (
    "id" SERIAL NOT NULL,
    "mail_id" INTEGER NOT NULL REFERENCES "order_mails"("id") ON DELETE CASCADE,
    "prod_order" TEXT NOT NULL,
    "matched_on" TEXT NOT NULL CHECK ("matched_on" IN ('contract', 'party_size', 'person')),
    "key" TEXT NOT NULL,
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_mail_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "order_mail_links_mail_id_prod_order_key" ON "order_mail_links"("mail_id", "prod_order");
CREATE INDEX "order_mail_links_prod_order_idx" ON "order_mail_links"("prod_order");
