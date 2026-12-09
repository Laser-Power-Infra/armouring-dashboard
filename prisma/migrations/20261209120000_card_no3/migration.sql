-- Card No. 3 (MD 09-Dec-26): decimal Club & Run run order, row labels and the cover checks of each card issue.
ALTER TABLE "kgp_lots" ALTER COLUMN "run_order" SET DATA TYPE DOUBLE PRECISION;
ALTER TABLE "kgp_orders" ALTER COLUMN "run_order_in_lot" SET DATA TYPE DOUBLE PRECISION;
ALTER TABLE "card_plan" ADD COLUMN "labels" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "card_issues" ADD COLUMN "checks" JSONB;
