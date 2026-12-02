-- Dhulagori plant (demo): its own tables, prefixed dhulagori_. Additive only: creates 5 new tables and their indexes;
-- no existing table, column or row is changed or removed.
-- CreateTable
CREATE TABLE "dhulagori_erp_prod" (
    "id" SERIAL NOT NULL,
    "day" DATE NOT NULL,
    "godown_code" TEXT NOT NULL,
    "godown_name" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT NOT NULL,
    "item_nature" TEXT,
    "item_group" TEXT,
    "um" TEXT,
    "qty" DOUBLE PRECISION NOT NULL,
    "txn_count" INTEGER NOT NULL,

    CONSTRAINT "dhulagori_erp_prod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhulagori_grid_prod" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "plant_code" TEXT NOT NULL,
    "plant_name" TEXT,
    "machine_code" TEXT,
    "machine_name" TEXT NOT NULL,
    "machine_type" TEXT,
    "item_code" TEXT,
    "item_name" TEXT,
    "um" TEXT,
    "qty_m" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "dhulagori_grid_prod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhulagori_sync_runs" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL CHECK ("source" IN ('ERP', 'GRID')),
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "rows" INTEGER,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,

    CONSTRAINT "dhulagori_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhulagori_machine_confirms" (
    "id" SERIAL NOT NULL,
    "machine" TEXT NOT NULL,
    "um" TEXT NOT NULL,
    "confirmed" BOOLEAN NOT NULL,
    "figures" JSONB NOT NULL,
    "note" TEXT,
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dhulagori_machine_confirms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhulagori_rules" (
    "id" SERIAL NOT NULL,
    "rule_no" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL CHECK ("status" IN ('ACTIVE', 'DELETED')),
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dhulagori_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dhulagori_erp_prod_godown_code_day_idx" ON "dhulagori_erp_prod"("godown_code", "day");

-- CreateIndex
CREATE INDEX "dhulagori_grid_prod_machine_name_day_idx" ON "dhulagori_grid_prod"("machine_name", "day");

-- CreateIndex
CREATE INDEX "dhulagori_machine_confirms_machine_um_at_idx" ON "dhulagori_machine_confirms"("machine", "um", "at");

-- CreateIndex
CREATE UNIQUE INDEX "dhulagori_rules_rule_no_version_key" ON "dhulagori_rules"("rule_no", "version");

