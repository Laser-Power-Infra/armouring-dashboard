-- Factory part, phase 2: photo entry (material in, steel coil to bobbin) and the item master copy.
-- Additive only: six new tables and their indexes. No existing table, column or row is changed or removed.
CREATE TABLE "material_receipts" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL CHECK ("source" IN ('intercompany', 'bought', 'inhouse')),
    "party" TEXT NOT NULL CHECK (length(trim("party")) > 0),
    "doc_no" TEXT NOT NULL CHECK (length(trim("doc_no")) > 0),
    "doc_date" DATE,
    "note" TEXT,
    "saved_by" TEXT NOT NULL,
    "saved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "material_receipts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "material_receipts_saved_at_idx" ON "material_receipts"("saved_at");

CREATE TABLE "material_receipt_lines" (
    "id" SERIAL NOT NULL,
    "receipt_id" INTEGER NOT NULL REFERENCES "material_receipts"("id") ON DELETE CASCADE,
    "seq" INTEGER NOT NULL,
    "item_text" TEXT NOT NULL,
    "item_code" TEXT,
    "linked_by" TEXT,
    "qty" DOUBLE PRECISION,
    "unit" TEXT,
    "weight_kg" DOUBLE PRECISION CHECK ("weight_kg" IS NULL OR "weight_kg" >= 0),
    "lot_no" TEXT,
    "drum_code" TEXT,
    CONSTRAINT "material_receipt_lines_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "material_receipt_lines_item_code_idx" ON "material_receipt_lines"("item_code");

CREATE TABLE "steel_coils" (
    "id" SERIAL NOT NULL,
    "coil_no" TEXT NOT NULL CHECK (length(trim("coil_no")) > 0),
    "heat_no" TEXT,
    "weight_kg" DOUBLE PRECISION CHECK ("weight_kg" IS NULL OR "weight_kg" >= 0),
    "item_text" TEXT,
    "saved_by" TEXT NOT NULL,
    "saved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "steel_coils_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "steel_coils_coil_no_idx" ON "steel_coils"("coil_no");

CREATE TABLE "coil_bobbins" (
    "id" SERIAL NOT NULL,
    "coil_id" INTEGER NOT NULL REFERENCES "steel_coils"("id") ON DELETE CASCADE,
    "bobbin_no" TEXT NOT NULL CHECK (length(trim("bobbin_no")) > 0),
    "weight_kg" DOUBLE PRECISION CHECK ("weight_kg" IS NULL OR "weight_kg" >= 0),
    "lot_no" TEXT,
    CONSTRAINT "coil_bobbins_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "coil_bobbins_coil_id_bobbin_no_key" ON "coil_bobbins"("coil_id", "bobbin_no");
CREATE INDEX "coil_bobbins_bobbin_no_idx" ON "coil_bobbins"("bobbin_no");

CREATE TABLE "factory_photos" (
    "id" SERIAL NOT NULL,
    "point" TEXT NOT NULL CHECK ("point" IN ('material_external', 'material_inhouse', 'steel_bobbin')),
    "blob_path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "taken_by" TEXT NOT NULL,
    "taken_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ocr" JSONB,
    "ocr_cost_usd" DOUBLE PRECISION,
    "receipt_id" INTEGER REFERENCES "material_receipts"("id") ON DELETE SET NULL,
    "coil_id" INTEGER REFERENCES "steel_coils"("id") ON DELETE SET NULL,
    CONSTRAINT "factory_photos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "factory_photos_point_taken_at_idx" ON "factory_photos"("point", "taken_at");

CREATE TABLE "factory_items" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "grp" TEXT,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "factory_items_pkey" PRIMARY KEY ("code")
);
