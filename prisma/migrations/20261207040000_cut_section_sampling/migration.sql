-- Factory part, phase 3: cut-section sampling by IS (scale of sampling, checks, stage lots, readings).
-- Additive only: four new tables, seeded with the 1988 editions' Appendix A Table 9 and the acceptance checks.
-- Fixed limits are the commonly applied 1988 values: QC to confirm against the plant's copies; an admin can edit them.
CREATE TABLE "is_sampling" (
    "standard" TEXT NOT NULL,
    "edition" TEXT NOT NULL,
    "lot_from" INTEGER NOT NULL CHECK ("lot_from" >= 1),
    "lot_to" INTEGER CHECK ("lot_to" IS NULL OR "lot_to" >= "lot_from"),
    "sample" INTEGER NOT NULL CHECK ("sample" >= 1),
    "accept" INTEGER NOT NULL CHECK ("accept" >= 0),
    CONSTRAINT "is_sampling_pkey" PRIMARY KEY ("standard", "edition", "lot_from")
);

CREATE TABLE "is_checks" (
    "id" SERIAL NOT NULL,
    "standard" TEXT NOT NULL,
    "edition" TEXT NOT NULL,
    "stage" TEXT NOT NULL CHECK ("stage" IN ('conductor', 'insulation', 'inner', 'armouring', 'outer', 'testing')),
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('min', 'max', 'ok')),
    "limit" DOUBLE PRECISION,
    "only_for" TEXT CHECK ("only_for" IS NULL OR "only_for" IN ('XLPE', 'PVC')),
    "note" TEXT,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "is_checks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "is_checks_standard_edition_stage_idx" ON "is_checks"("standard", "edition", "stage");

CREATE TABLE "stage_lots" (
    "id" SERIAL NOT NULL,
    "lot_no" TEXT NOT NULL,
    "stage" TEXT NOT NULL CHECK ("stage" IN ('conductor', 'insulation', 'inner', 'armouring', 'outer', 'testing')),
    "standard" TEXT NOT NULL,
    "edition" TEXT NOT NULL,
    "drums" INTEGER NOT NULL CHECK ("drums" >= 1),
    "sample" INTEGER NOT NULL CHECK ("sample" >= 1),
    "accept" INTEGER NOT NULL CHECK ("accept" >= 0),
    "picked" INTEGER[] NOT NULL,
    "limits" JSONB NOT NULL DEFAULT '{}',
    "started_by" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stage_lots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "stage_lots_lot_no_stage_key" ON "stage_lots"("lot_no", "stage");

CREATE TABLE "cut_samples" (
    "id" SERIAL NOT NULL,
    "stage_lot_id" INTEGER NOT NULL REFERENCES "stage_lots"("id") ON DELETE CASCADE,
    "drum_no" INTEGER NOT NULL,
    "check_id" INTEGER NOT NULL,
    "check_name" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "ok" BOOLEAN,
    "limit" DOUBLE PRECISION,
    "kind" TEXT NOT NULL,
    "pass" BOOLEAN NOT NULL,
    "edition" TEXT NOT NULL,
    "by" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cut_samples_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cut_samples_stage_lot_id_drum_no_check_id_key" ON "cut_samples"("stage_lot_id", "drum_no", "check_id");

INSERT INTO "is_sampling" ("standard", "edition", "lot_from", "lot_to", "sample", "accept") VALUES
    ('IS 7098-1', '1988', 1, 50, 2, 0),
    ('IS 7098-1', '1988', 51, 100, 5, 0),
    ('IS 7098-1', '1988', 101, 300, 13, 0),
    ('IS 7098-1', '1988', 301, 500, 20, 1),
    ('IS 7098-1', '1988', 501, NULL, 32, 2),
    ('IS 1554-1', '1988', 1, 50, 2, 0),
    ('IS 1554-1', '1988', 51, 100, 5, 0),
    ('IS 1554-1', '1988', 101, 300, 13, 0),
    ('IS 1554-1', '1988', 301, 500, 20, 1),
    ('IS 1554-1', '1988', 501, NULL, 32, 2);

INSERT INTO "is_checks" ("standard", "edition", "stage", "name", "unit", "kind", "limit", "only_for", "note", "seq") VALUES
    ('IS 7098-1', '1988', 'conductor', 'Resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot: IS 8130 table value for the size', 1),
    ('IS 7098-1', '1988', 'conductor', 'Tensile strength (aluminium wire)', 'N/mm²', 'min', NULL, NULL, 'Limit per lot: IS 8130 for the class and size', 2),
    ('IS 7098-1', '1988', 'conductor', 'Wrapping test (aluminium)', NULL, 'ok', NULL, NULL, 'IS 8130', 3),
    ('IS 7098-1', '1988', 'insulation', 'Insulation thickness, average', 'mm', 'min', NULL, NULL, 'Limit per lot: nominal for the size', 4),
    ('IS 7098-1', '1988', 'insulation', 'Insulation thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: nominal − (0.1 mm + 10% of nominal)', 5),
    ('IS 7098-1', '1988', 'insulation', 'Tensile strength', 'N/mm²', 'min', 12.5, NULL, '1988 value; QC to confirm', 6),
    ('IS 7098-1', '1988', 'insulation', 'Elongation at break', '%', 'min', 200, 'XLPE', '1988 value; QC to confirm', 7),
    ('IS 7098-1', '1988', 'insulation', 'Hot set: elongation under load', '%', 'max', 175, 'XLPE', '1988 value; QC to confirm', 9),
    ('IS 7098-1', '1988', 'insulation', 'Hot set: permanent elongation', '%', 'max', 15, 'XLPE', '1988 value; QC to confirm', 10),
    ('IS 7098-1', '1988', 'inner', 'Inner sheath thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: from the table for the diameter', 11),
    ('IS 7098-1', '1988', 'armouring', 'Armour wire / strip size', 'mm', 'min', NULL, NULL, 'Limit per lot: IS 3975 nominal less tolerance', 12),
    ('IS 7098-1', '1988', 'armouring', 'Armour resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot', 13),
    ('IS 7098-1', '1988', 'outer', 'Outer sheath thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: Table 8, armoured minimum', 14),
    ('IS 7098-1', '1988', 'outer', 'Tensile strength', 'N/mm²', 'min', 12.5, NULL, '1988 value; QC to confirm', 15),
    ('IS 7098-1', '1988', 'outer', 'Elongation at break', '%', 'min', 150, NULL, '1988 value; QC to confirm', 16),
    ('IS 7098-1', '1988', 'testing', 'Conductor resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot; routine test on every drum', 17),
    ('IS 7098-1', '1988', 'testing', 'High voltage 3 kV, 5 min', NULL, 'ok', NULL, NULL, 'Routine test on every drum (clause 15.3)', 18),
    ('IS 1554-1', '1988', 'conductor', 'Resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot: IS 8130 table value for the size', 1),
    ('IS 1554-1', '1988', 'conductor', 'Tensile strength (aluminium wire)', 'N/mm²', 'min', NULL, NULL, 'Limit per lot: IS 8130 for the class and size', 2),
    ('IS 1554-1', '1988', 'conductor', 'Wrapping test (aluminium)', NULL, 'ok', NULL, NULL, 'IS 8130', 3),
    ('IS 1554-1', '1988', 'insulation', 'Insulation thickness, average', 'mm', 'min', NULL, NULL, 'Limit per lot: nominal for the size', 4),
    ('IS 1554-1', '1988', 'insulation', 'Insulation thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: nominal − (0.1 mm + 10% of nominal)', 5),
    ('IS 1554-1', '1988', 'insulation', 'Tensile strength', 'N/mm²', 'min', 12.5, NULL, '1988 value; QC to confirm', 6),
    ('IS 1554-1', '1988', 'insulation', 'Elongation at break', '%', 'min', 150, 'PVC', '1988 value; QC to confirm', 8),
    ('IS 1554-1', '1988', 'inner', 'Inner sheath thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: from the table for the diameter', 11),
    ('IS 1554-1', '1988', 'armouring', 'Armour wire / strip size', 'mm', 'min', NULL, NULL, 'Limit per lot: IS 3975 nominal less tolerance', 12),
    ('IS 1554-1', '1988', 'armouring', 'Armour resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot', 13),
    ('IS 1554-1', '1988', 'outer', 'Outer sheath thickness, smallest', 'mm', 'min', NULL, NULL, 'Limit per lot: Table 8, armoured minimum', 14),
    ('IS 1554-1', '1988', 'outer', 'Tensile strength', 'N/mm²', 'min', 12.5, NULL, '1988 value; QC to confirm', 15),
    ('IS 1554-1', '1988', 'outer', 'Elongation at break', '%', 'min', 150, NULL, '1988 value; QC to confirm', 16),
    ('IS 1554-1', '1988', 'testing', 'Conductor resistance at 20 °C', 'ohm/km', 'max', NULL, NULL, 'Limit per lot; routine test on every drum', 17),
    ('IS 1554-1', '1988', 'testing', 'High voltage 3 kV, 5 min', NULL, 'ok', NULL, NULL, 'Routine test on every drum (clause 15.3)', 18);
