-- Card No. 2 templates (rules v5.1): section title / head / supervisors and each machine's inspection checklist.
ALTER TABLE "c5_section" ADD COLUMN "title" TEXT NOT NULL DEFAULT '', ADD COLUMN "head" TEXT NOT NULL DEFAULT '', ADD COLUMN "supervisors" TEXT NOT NULL DEFAULT '';
ALTER TABLE "c5_machine" ADD COLUMN "inspection" TEXT;
