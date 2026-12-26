// The job of the GeM results (rules in gem-results.ts): which tenders are read, and what is written. Server only.
//   Read: GeM tenders we participated in (APM yes, as Submitted bids lists them) that still wait for a result; the one read
//   longest ago first, each at most once in RECHECK_HOURS.
//   Written: the changed cells, with a line in the activity log under "GeM results"; and on every tender read, what GeM said
//   and when, in resultAutomationStatus (a column the old app had for this and no code wrote any more).
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { changesFor, findOnGem, GEM_ACTOR, GemError, gemNumber, PENDING_STATUS, type GemReader } from "./gem-results.ts";

export const RECHECK_HOURS = 20;
export type GemRow = { id: number; referenceNo: string; docketNo: string | null; note: string; changes: Record<string, unknown> };
/** `waiting`: tenders still to read after this run; `stopped`: why the run ended early, in words. */
export type GemRunResult = { toRead: number; read: number; changed: number; waiting: number; stopped: string | null; rows: GemRow[] };

const SELECT = {
  id: true, referenceNo: true, docketNo: true, resultAutomationStatus: true, currentStatus: true, deadline: true, ourRank: true, ourValue: true,
  nameOfRank1: true, valueOfRank1: true, nameOfRank2: true, valueOfRank2: true,
} as const;

/** "2026-12-26T11:05Z GeM: awarded, ..." : when it was read, then what GeM said. */
export const stamped = (now: Date, note: string) => `${now.toISOString().slice(0, 16)}Z ${note}`;
/** When a tender was last read; 0 = never. */
export const readAt = (status: string | null) => {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z) GeM/.exec(status ?? "");
  return m ? Date.parse(m[1]) : 0;
};

export async function gemResultsStep(db: PrismaClient, site: GemReader, o: { max?: number; budgetMs?: number; dryRun?: boolean; now?: Date } = {}): Promise<GemRunResult> {
  const t0 = Date.now();
  const now = o.now ?? new Date();
  const waiting = await db.tenderMerged.findMany({
    where: { tenderType: "GEM", apm: "YES", participated: true, deleteRequestedAt: null, OR: [{ currentStatus: null }, { currentStatus: { in: ["", ...PENDING_STATUS] } }] },
    select: SELECT,
    orderBy: { id: "asc" },
  });
  const todo = waiting
    .flatMap((t) => (gemNumber(t.referenceNo) ? [{ t, ref: gemNumber(t.referenceNo)!, at: readAt(t.resultAutomationStatus) }] : []))
    .filter((x) => now.getTime() - x.at > RECHECK_HOURS * 3_600_000)
    .sort((a, b) => a.at - b.at);
  const res: GemRunResult = { toRead: todo.length, read: 0, changed: 0, waiting: todo.length, stopped: null, rows: [] };
  for (const { t, ref } of todo.slice(0, o.max ?? 25)) {
    if (Date.now() - t0 > (o.budgetMs ?? 220_000)) {
      res.stopped = "time for this run is used";
      break;
    }
    let found;
    try {
      found = await findOnGem(site, ref);
    } catch (e) {
      if (!(e instanceof GemError)) throw e;
      res.stopped = e.message;
      console.error("[GemResults]", ref, e.message);
      break;
    }
    const { data, note } = found ? changesFor(t, found) : { data: {}, note: "GeM: not found on its lists" };
    const changed = Object.keys(data).length > 0;
    let wrote = false;
    if (!o.dryRun)
      wrote = await db.$transaction(async (tx) => {
        // Written only while the cells read are still as they were: an edit made in these seconds stays.
        const { id, currentStatus, deadline, ourRank, ourValue, nameOfRank1, valueOfRank1, nameOfRank2, valueOfRank2 } = t;
        const seen = { currentStatus, deadline, ourRank, ourValue, nameOfRank1, valueOfRank1, nameOfRank2, valueOfRank2 };
        const done = changed && (await tx.tenderMerged.updateMany({ where: { id, ...seen }, data: data as Prisma.TenderMergedUpdateManyMutationInput })).count === 1;
        await tx.tenderMerged.updateMany({ where: { id }, data: { resultAutomationStatus: stamped(now, note) } });
        if (done)
          await tx.activityLog.create({
            data: { userId: null, userName: GEM_ACTOR, userEmail: null, action: "UPDATE", tableName: "TenderMerged", recordId: String(id), referenceNo: t.referenceNo, details: `Updated ${Object.entries(data).map(([k, v]) => `${k} to "${v instanceof Date ? v.toISOString() : v}"`).join(", ")} on tender #${id} (automatic). ${note}` },
          });
        return done;
      });
    res.read++;
    res.waiting--;
    if (o.dryRun ? changed : wrote) res.changed++;
    res.rows.push({ id: t.id, referenceNo: t.referenceNo, docketNo: t.docketNo, note, changes: data });
  }
  return res;
}
