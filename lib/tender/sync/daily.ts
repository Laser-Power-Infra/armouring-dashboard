// The tender daily job (laser-tender lib/dailyJobs.ts runDailyRefreshAndAllocate): Smartsheet refresh, then allocation, then
// Google Sheets, supply history, logistics and the recost of unsent offers. `success` = refresh saved something and the
// allocation did not fail; the later steps are reported on their own (and in sync_log) and never change it.
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { prismaDb } from "../sql.ts";
import { syncSmartsheet } from "./smartsheet.ts";
import { runGsheetsSync, type GsheetsResult } from "./gsheets.ts";
import { runSupplyHistorySync, type SupplyCounts } from "./supply-history.ts";
import { runLogisticsSync, type LogisticsResult } from "./logistics.ts";

const TX_MS = 10 * 60_000; // a whole tab / ERP table / sheet is one transaction
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const istDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export type Step = "smartsheet" | "gsheets" | "supply" | "logistics";

export interface DailyResult {
  success: boolean;
  dryRun?: boolean;
  error?: string;
  refresh: { status: "ok" | "partial" | "failed"; inserted?: number; updated?: number; skipped?: number; failed?: number; enquiry?: unknown; enquiryError?: string; current?: number };
  allocate: { status: "ok" | "skipped" | "failed"; reason?: string; updated?: number; matched?: number } & Record<string, unknown>;
  sheets?: { status: "ok" | "partial" | "failed"; reason?: string } & Partial<GsheetsResult>;
  supply?: { status: "ok" | "failed"; reason?: string } & Partial<SupplyCounts>;
  logistics?: { status: "ok" | "partial" | "failed"; reason?: string } & Partial<LogisticsResult>;
  recost?: { status: "ok" | "partial" | "failed"; checked?: number; revised?: string[]; failed?: string[]; reason?: string };
  durationMs: number;
}

// laser-tender lib/dailyJobs.ts:42 – on globalThis so every bundled copy shares the no-overlap flag.
const globalForDaily = globalThis as unknown as { tenderDailyRunning?: boolean };

/** laser-tender lib/dailyJobs.ts:45. `only`: one step (npm scripts); `dryRun`: every step reads its source and writes nothing. */
export async function runTenderDaily(client: PrismaClient, opts: { allocate?: boolean; dryRun?: boolean; only?: Step } = {}): Promise<DailyResult> {
  const { dryRun = false, only } = opts;
  const allocate = opts.allocate !== false && !dryRun && !only;
  const startedAt = Date.now();
  if (globalForDaily.tenderDailyRunning) {
    console.warn("[TenderDaily] A run is already in progress; not starting another");
    return { success: false, error: "already running", refresh: { status: "failed" }, allocate: { status: "skipped", reason: "a run is already in progress" }, durationMs: 0 };
  }
  globalForDaily.tenderDailyRunning = true;
  const db = prismaDb(client, TX_MS);
  const want = (s: Step) => !only || only === s;
  try {
    const result: DailyResult = { success: false, dryRun: dryRun || undefined, refresh: { status: "failed" }, allocate: { status: "skipped" }, durationMs: 0 };

    // laser-tender lib/dailyJobs.ts:72-108
    let refreshed = false;
    if (want("smartsheet")) {
      try {
        const s = await syncSmartsheet(db, { full: true, dryRun });
        const sync = s.tender;
        if (sync) {
          const counts = `${sync.inserted} inserted, ${sync.updated} updated, ${sync.skipped} skipped, ${sync.failed} failed`;
          result.refresh = { status: "ok", ...sync, enquiry: s.enquiry, enquiryError: s.enquiryError };
          if (sync.failed > 0 && sync.inserted + sync.updated === 0) {
            result.refresh.status = "failed"; // every row failed: the table is stale, do not allocate on it
            console.warn(`[TenderDaily] Refresh saved nothing (${counts})`);
          } else {
            refreshed = true;
            if (sync.failed > 0) result.refresh.status = "partial";
            console.log(`[TenderDaily] Refresh done: ${counts}`);
          }
        } else {
          result.refresh.enquiryError = s.enquiryError;
          console.warn("[TenderDaily] Refresh did not complete (see the [SmartsheetSync] lines above)");
        }
      } catch (err) {
        console.error("[TenderDaily] Refresh failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:110-136
    let allocationFailed = false;
    if (!allocate) {
      result.allocate = { status: "skipped", reason: dryRun ? "dry run" : only ? `only ${only}` : "allocation not requested" };
    } else if (!refreshed) {
      result.allocate = { status: "skipped", reason: "refresh did not complete" };
      console.warn("[TenderDaily] Allocation skipped because the refresh did not complete");
    } else {
      try {
        // imported when used: a step whose module fails to load fails alone (node scripts load each module as written)
        const { allocateTenders, TENDER_ALLOCATION_ASSIGNEES } = await import("../allocation.ts");
        const plan = await allocateTenders(client, "scheduler");
        const perPerson = Object.fromEntries(TENDER_ALLOCATION_ASSIGNEES.map((a) => [a, Object.values(plan.byCategory).reduce((sum, b) => sum + b[a], 0)]));
        result.allocate = { status: "ok", updated: plan.totalUpdated, matched: plan.totalMatched, ...perPerson };
        console.log(`[TenderDaily] Allocation done: ${plan.totalUpdated} of ${plan.totalMatched} unallocated tenders assigned`);
      } catch (err) {
        allocationFailed = true;
        result.allocate = { status: "failed", reason: msg(err) };
        console.error("[TenderDaily] Allocation failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:138-155 – Google Sheets last of the core steps: slow, never part of `success`.
    if (want("gsheets")) {
      try {
        const s = await runGsheetsSync(db, "all", dryRun);
        result.sheets = { status: s.failed.length ? "partial" : "ok", ...s };
      } catch (err) {
        result.sheets = { status: "failed", reason: msg(err) };
        console.error("[TenderDaily] Google Sheets sync failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:157-172
    if (want("supply")) {
      try {
        result.supply = { status: "ok", ...(await runSupplyHistorySync(db, dryRun)) };
      } catch (err) {
        result.supply = { status: "failed", reason: msg(err) };
        console.error("[TenderDaily] Supply history sync failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:174-189 – after the sheets: the views need the truck sheet.
    if (want("logistics")) {
      try {
        const l = await runLogisticsSync(db, client, { dryRun });
        result.logistics = { status: l.failed.length ? (l.tables ? "partial" : "failed") : "ok", ...l };
      } catch (err) {
        result.logistics = { status: "failed", reason: msg(err) };
        console.error("[TenderDaily] Logistics sync failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:191-206 – unsent offers recosted at today's rates, as drafts. Not in a dry run.
    if (!only && !dryRun) {
      try {
        const { recostUnsent } = await import("../costing/recost.ts");
        const r = await recostUnsent(client, istDate());
        result.recost = { status: r.failed.length ? "partial" : "ok", checked: r.checked, revised: r.revised, failed: r.failed };
      } catch (err) {
        result.recost = { status: "failed", reason: msg(err) };
        console.error("[TenderDaily] Recost of unsent offers failed:", msg(err));
      }
    }

    // laser-tender lib/dailyJobs.ts:208-213 (a single-step run succeeds on its own step)
    if (only && only !== "smartsheet") {
      const st = { gsheets: result.sheets, supply: result.supply, logistics: result.logistics }[only];
      result.success = st?.status === "ok";
      if (!result.success) result.error = `${only} ${st?.status ?? "failed"}`;
    } else {
      result.success = refreshed && !allocationFailed;
      if (!refreshed) result.error = "refresh did not complete";
      else if (allocationFailed) result.error = "allocation failed";
    }
    result.durationMs = Date.now() - startedAt;
    console.log(`[TenderDaily] Run finished in ${(result.durationMs / 1000).toFixed(1)}s (success=${result.success})`);
    return result;
  } finally {
    globalForDaily.tenderDailyRunning = false;
  }
}
