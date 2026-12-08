-- MD rule R5: the delivery location of every production order, recorded within 3 days of issue (owner Jayanta).
-- issued_on = the day the order first appeared in the ERP copy; NULL = already open when tracking started (09-Dec-26).
CREATE TABLE "prod_order_delivery" (
    "prod_order" TEXT NOT NULL,
    "issued_on" DATE,
    "location" TEXT,
    "not_known" BOOLEAN NOT NULL DEFAULT false,
    "expected_di_date" DATE,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ,
    CONSTRAINT "prod_order_delivery_pkey" PRIMARY KEY ("prod_order")
);
INSERT INTO "prod_order_delivery" ("prod_order") SELECT DISTINCT "prod_order" FROM "sales_prod_orders" ON CONFLICT DO NOTHING;
