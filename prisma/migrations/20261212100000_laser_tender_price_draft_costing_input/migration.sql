-- laser-tender catch-up (12-Dec-26): its migrations 20261212090000_price_quote_draft and 20261213090000_costing_item_input, as they are. Add-only.
-- Price-move guardrails (10 Dec 2026): party mails start as drafts that Puja approves; auto-send is a setting, off by default.
-- Rows before this were sent straight away, hence the 'SENT' default.
ALTER TABLE "price_quote_event" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'SENT',
  ADD COLUMN "mails" JSONB,
  ADD COLUMN "decision" JSONB,
  ADD COLUMN "approved_by" TEXT,
  ADD COLUMN "approved_at" TIMESTAMPTZ(6);

-- Costing inputs typed per item by an admin (layer weights, % overrides, drum per km), 11 Dec 2026.
CREATE TABLE "costing_item_input" (
    "item_id" BIGINT NOT NULL,
    "layers" JSONB NOT NULL DEFAULT '[]',
    "pct" JSONB NOT NULL DEFAULT '{}',
    "drum_per_km" DECIMAL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "costing_item_input_pkey" PRIMARY KEY ("item_id")
);
ALTER TABLE "costing_item_input" ADD CONSTRAINT "costing_item_input_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "enquiry_item"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
