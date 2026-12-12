-- Drum purchase: drum production receipts and flange issues per day (ERP STK_MOVEMENT_FY, TNATURE = PROD), both
-- plants, for the production-entry check of every drum made (Puja 12-Dec-26). A sync replaces it. Read only on ERP.
CREATE TABLE IF NOT EXISTS "dp_production" (
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "day" DATE NOT NULL,
  "item_code" TEXT NOT NULL,
  "item_name" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('drum','flange')),
  "made" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "issued" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "as_of" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("plant", "day", "item_code")
);
