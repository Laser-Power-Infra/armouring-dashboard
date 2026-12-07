-- MC request / approval / MC-no. reply mails from the order mailbox. Additive: one new table.
CREATE TABLE "mc_mails" (
    "id" SERIAL NOT NULL,
    "gmail_id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('request', 'approval', 'mc_reply', 'other')),
    "contract_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "mc_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "prod_orders" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "snippet" TEXT,
    "read_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mc_mails_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mc_mails_gmail_id_key" ON "mc_mails"("gmail_id");
CREATE INDEX "mc_mails_thread_id_idx" ON "mc_mails"("thread_id");
CREATE INDEX "mc_mails_received_at_idx" ON "mc_mails"("received_at");
