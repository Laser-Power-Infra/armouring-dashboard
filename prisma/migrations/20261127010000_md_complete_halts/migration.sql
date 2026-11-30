-- 27-Nov-26 (Deepak's mail): stage-wise MD complete on the Club & Run order (CR-B-08), and halt days on the card issue
-- instead of a 0-quantity job line. Additive only.
ALTER TABLE "kgp_orders" ADD COLUMN "md_complete" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "card_issues" ADD COLUMN "halts" JSONB;
