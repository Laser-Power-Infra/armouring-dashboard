-- Bobbin count check (Spooling Production Log › Bobbin Status G:J). Additive: one new table.
CREATE TABLE "bobbin_count_check" (
    "date" DATE NOT NULL,
    "total_counted" INTEGER,
    "owned" INTEGER,
    "difference" INTEGER,
    "loaded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bobbin_count_check_pkey" PRIMARY KEY ("date")
);
