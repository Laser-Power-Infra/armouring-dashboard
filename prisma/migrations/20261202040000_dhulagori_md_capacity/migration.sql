-- Dhulagori (demo), MD mail of 02-Dec-26: the MD's own capacity figure, editable rule inputs, demo card versions.
-- Additive only: two nullable columns on a Dhulagori table and two new Dhulagori tables. No existing row is changed or removed.
ALTER TABLE "dhulagori_machine_confirms"
    ADD COLUMN "value" DOUBLE PRECISION,
    ADD COLUMN "basis" TEXT CHECK ("basis" IN ('normal', 'best', 'custom', 'entered'));

CREATE TABLE "dhulagori_capacity_settings" (
    "id" SERIAL NOT NULL,
    "months" INTEGER NOT NULL CHECK ("months" BETWEEN 1 AND 24),
    "min_days" INTEGER NOT NULL CHECK ("min_days" BETWEEN 1 AND 200),
    "basis" TEXT NOT NULL CHECK ("basis" IN ('average', 'median', 'best')),
    "reason" TEXT NOT NULL,
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dhulagori_capacity_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dhulagori_card_versions" (
    "id" SERIAL NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "data" JSONB NOT NULL,
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dhulagori_card_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dhulagori_card_versions_version_key" ON "dhulagori_card_versions"("version");
