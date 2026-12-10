-- Master tables copied from the Power BI Master Data sheet (CONT EX 2 tabs), lib/master/sync.ts.
CREATE TABLE "master_sheet_tabs" (
    "key" TEXT NOT NULL,
    "tab" TEXT NOT NULL,
    "headers" JSONB NOT NULL,
    "rows" INTEGER NOT NULL DEFAULT 0,
    "synced_at" TIMESTAMPTZ,
    "checked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "problem" TEXT,
    CONSTRAINT "master_sheet_tabs_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "master_sheet_rows" (
    "key" TEXT NOT NULL,
    "row_no" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    CONSTRAINT "master_sheet_rows_pkey" PRIMARY KEY ("key", "row_no")
);
