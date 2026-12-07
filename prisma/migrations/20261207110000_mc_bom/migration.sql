-- BOM fixed at MC stage (non-chain), its changes, the non-chain -> chain BOM map, and non-chain BOM lines. Additive.
CREATE TABLE "mc_boms" (
    "contract_no" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "bom_id" TEXT NOT NULL,
    "drum_code" TEXT,
    "drum_name" TEXT,
    "packing_m" DOUBLE PRECISION,
    "pulled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mc_boms_pkey" PRIMARY KEY ("contract_no", "item_code")
);
CREATE TABLE "mc_bom_changes" (
    "id" SERIAL NOT NULL,
    "contract_no" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "field" TEXT NOT NULL CHECK ("field" IN ('bom', 'drum', 'packing')),
    "old_value" TEXT,
    "new_value" TEXT,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mc_bom_changes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mc_bom_changes_contract_no_item_code_idx" ON "mc_bom_changes"("contract_no", "item_code");
CREATE TABLE "bom_chain_map" (
    "mrp_bom" TEXT NOT NULL,
    "prod_bom" TEXT NOT NULL,
    CONSTRAINT "bom_chain_map_pkey" PRIMARY KEY ("mrp_bom", "prod_bom")
);
CREATE INDEX "bom_chain_map_prod_bom_idx" ON "bom_chain_map"("prod_bom");
CREATE TABLE "non_chain_bom_lines" (
    "bom_id" TEXT NOT NULL,
    "line_no" DOUBLE PRECISION NOT NULL,
    "material_code" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "um" TEXT,
    CONSTRAINT "non_chain_bom_lines_pkey" PRIMARY KEY ("bom_id", "line_no")
);
