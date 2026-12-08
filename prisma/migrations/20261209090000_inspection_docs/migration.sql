-- Inspection documents: each document marked ready per ERP offer, packing-list drum lengths, and the inspection visit.
CREATE TABLE "inspection_doc_ready" (
    "offer_no" TEXT NOT NULL,
    "doc" TEXT NOT NULL,
    "ready_by" TEXT NOT NULL,
    "ready_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_doc_ready_pkey" PRIMARY KEY ("offer_no", "doc")
);

CREATE TABLE "packing_drums" (
    "id" SERIAL NOT NULL,
    "offer_no" TEXT NOT NULL,
    "offer_slno" INTEGER NOT NULL,
    "drum_no" TEXT NOT NULL,
    "length_m" DOUBLE PRECISION NOT NULL CHECK ("length_m" > 0),
    "entered_by" TEXT NOT NULL,
    "entered_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "packing_drums_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "packing_drums_offer_no_offer_slno_drum_no_key" ON "packing_drums"("offer_no", "offer_slno", "drum_no");

CREATE TABLE "inspection_visits" (
    "offer_no" TEXT NOT NULL,
    "scheduled_on" DATE NOT NULL,
    "status" TEXT NOT NULL CHECK ("status" IN ('scheduled', 'ongoing', 'completed', 'not came')),
    "note" TEXT,
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "report_received_on" DATE,
    "report_entered_on" DATE,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_visits_pkey" PRIMARY KEY ("offer_no")
);
