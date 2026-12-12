-- Stage 1 enquiries: laser-tender's other list columns (CVA as text, attachment, the six other raw-material rates). Add-only.
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "cva_text" TEXT;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "attachment" TEXT;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "al_alloy_rate" DOUBLE PRECISION;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "semicon_rate" DOUBLE PRECISION;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "xlpe_rate" DOUBLE PRECISION;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "st2_rate" DOUBLE PRECISION;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "steel_rate" DOUBLE PRECISION;
ALTER TABLE "flow_enquiries" ADD COLUMN IF NOT EXISTS "filler_rate" DOUBLE PRECISION;
