import { db } from "@/lib/db";
import { runPriceMove } from "@/lib/tender/price-move";
import { istDate } from "@/lib/tender/sync/daily";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";

// Quotation price move (laser-tender app/api/scheduler/quote-price-move): aluminium price from DAILY RM RATES, close quotations
// with an ERP contract, run the price-move rules on covered Firm quotations. POST with Authorization: Bearer JOB_SECRET.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  try {
    const res = await runPriceMove(db, istDate());
    return Response.json({ success: res.errors.length === 0, ...res });
  } catch (err) {
    console.error("[PriceMove] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}
