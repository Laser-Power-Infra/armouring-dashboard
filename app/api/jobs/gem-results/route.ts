import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { switchedOff } from "@/lib/connectors";
import { db } from "@/lib/db";
import { gemSite } from "@/lib/tender-desk/gem-results";
import { gemResultsStep } from "@/lib/tender-desk/gem-results-run";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";

// GET /api/jobs/gem-results: the results of the GeM tenders we participated in, read from GeM's public pages (MD, 26-Dec-26;
// lib/tender-desk/gem-results.ts), called every hour by Vercel Cron (vercel.json). It takes no input and returns only counts.
// Switched on and off on the Connectors page.
//   GET ...?preview=1 with Authorization: Bearer JOB_SECRET: what it would change now on ten tenders; nothing is written.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  await connection(); // never at build time
  const preview = new URL(req.url).searchParams.has("preview");
  const off = preview ? null : await switchedOff("gem-results");
  if (off) return off;
  try {
    const { rows, ...counts } = await gemResultsStep(db, gemSite(), { dryRun: preview, max: preview ? 10 : 25 });
    if (!preview && counts.changed > 0) changedOutside();
    // GeM not answering is a failed run, so the scheduler shows it; a run that only used up its time is not.
    const ok = !counts.stopped?.startsWith("GeM");
    return Response.json({ ok, ...counts, ...(preview ? { preview: true, rows } : {}) }, { status: ok ? 200 : 502 });
  } catch (err) {
    console.error("[GemResults]", err);
    return Response.json({ ok: false, error: "run failed" }, { status: 500 });
  }
}
