-- Drum purchase module, phases 1–2 (docs/club-and-run-drum-purchase-developer-guide.md; Puja 12-Dec-26). Add-only.
CREATE TABLE IF NOT EXISTS "dp_items" (
  "code" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('flange','inner_batten','outer_batten','gutka','tie_rod','bush_plate','other')),
  "unit" TEXT NOT NULL DEFAULT 'NO',
  "dia" DOUBLE PRECISION, "thick" DOUBLE PRECISION, "c" DOUBLE PRECISION,
  "seg" INTEGER NOT NULL DEFAULT 0,
  "flange_key" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "dp_items_flange_key_idx" ON "dp_items" ("flange_key");

CREATE TABLE IF NOT EXISTS "dp_drum_bom" (
  "id" SERIAL PRIMARY KEY,
  "drum_code" TEXT NOT NULL,
  "drum_name" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "qty_per_drum" DOUBLE PRECISION NOT NULL,
  "source" TEXT NOT NULL,
  "confirmed_by" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "dp_drum_bom_drum_code_item_code_key" ON "dp_drum_bom" ("drum_code", "item_code");

CREATE TABLE IF NOT EXISTS "dp_vendors" (
  "name" TEXT PRIMARY KEY,
  "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "active" BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS "dp_vendor_rules" (
  "id" SERIAL PRIMARY KEY,
  "vendor" TEXT NOT NULL,
  "item_group" TEXT NOT NULL,
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "priority" INTEGER NOT NULL DEFAULT 1,
  "speed" TEXT CHECK ("speed" IS NULL OR "speed" IN ('fast','slow')),
  "lead_days" DOUBLE PRECISION, "per_qty" DOUBLE PRECISION, "cap_per_day" DOUBLE PRECISION,
  "moq" DOUBLE PRECISION, "moq_unit" TEXT, "note" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updated_by" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "dp_vendor_rules_vendor_item_group_plant_key" ON "dp_vendor_rules" ("vendor", "item_group", "plant");

CREATE TABLE IF NOT EXISTS "dp_order_drums" (
  "key" TEXT PRIMARY KEY,
  "pack_length" DOUBLE PRECISION, "drum_type" TEXT, "drum_code" TEXT, "drum_name" TEXT, "outer_flag" TEXT,
  "imported_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "dp_stock" (
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "item_code" TEXT NOT NULL,
  "qty" DOUBLE PRECISION NOT NULL,
  "source" TEXT NOT NULL,
  "as_of" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("plant", "item_code", "source")
);

CREATE TABLE IF NOT EXISTS "dp_requisitions" (
  "req_no" INTEGER PRIMARY KEY,
  "date" DATE,
  "requester" TEXT NOT NULL,
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "item_text" TEXT NOT NULL,
  "item_code" TEXT,
  "mc_no" TEXT,
  "qty" DOUBLE PRECISION NOT NULL,
  "delivered" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT CHECK ("status" IS NULL OR "status" IN ('PENDING','CLOSED')),
  "approval" TEXT CHECK ("approval" IS NULL OR "approval" IN ('APPROVED','CANCELLED')),
  "approved_by" TEXT, "approved_at" TIMESTAMPTZ,
  "plan_backed" BOOLEAN, "reason" TEXT, "remarks" TEXT,
  "source" TEXT NOT NULL DEFAULT 'app' CHECK ("source" IN ('sheet','app','draft')),
  "import_note" TEXT, "created_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "dp_requisitions_plant_item_code_idx" ON "dp_requisitions" ("plant", "item_code");

CREATE TABLE IF NOT EXISTS "dp_changes" (
  "id" BIGSERIAL PRIMARY KEY,
  "at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "by" TEXT NOT NULL, "tbl" TEXT NOT NULL, "key" TEXT NOT NULL, "field" TEXT NOT NULL,
  "old_value" TEXT, "new_value" TEXT
);
CREATE INDEX IF NOT EXISTS "dp_changes_tbl_key_idx" ON "dp_changes" ("tbl", "key");
