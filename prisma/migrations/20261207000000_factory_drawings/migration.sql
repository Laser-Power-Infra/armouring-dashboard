-- Factory part, phase 1 (build plan of 07-Dec-26): drawing links and the factory change log.
-- Additive only: two new tables and their indexes. No existing table, column or row is changed or removed.
CREATE TABLE "factory_drawings" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL CHECK (length(trim("title")) > 0),
    "url" TEXT NOT NULL CHECK ("url" LIKE 'https://%'),
    "match_kind" TEXT NOT NULL CHECK ("match_kind" IN ('fg_item', 'cable')),
    "match_value" TEXT NOT NULL CHECK (length(trim("match_value")) > 0),
    "added_by" TEXT NOT NULL,
    "added_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_drawings_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "factory_drawings_match_kind_match_value_idx" ON "factory_drawings"("match_kind", "match_value");

CREATE TABLE "factory_changes" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "tbl" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "action" TEXT NOT NULL CHECK ("action" IN ('add', 'remove')),
    "detail" JSONB,

    CONSTRAINT "factory_changes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "factory_changes_tbl_key_idx" ON "factory_changes"("tbl", "key");
