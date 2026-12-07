-- Spooling lots: the production order nos each lot is wound for (from the Production Planning sheet). Additive.
ALTER TABLE "lots" ADD COLUMN "prod_orders" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
