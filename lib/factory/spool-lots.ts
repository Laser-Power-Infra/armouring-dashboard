// Spooling lots: the lot block (M:X) of "Spooling Production Log" › Production Planning (documentation.md, source
// `lots`), for Armouring 5's spooling. Read-only towards the sheet. A lot is open when its status is not Complete, it is
// not marked complete by hand, and its plan row (A:K, whose H lists the lot nos) is not marked complete.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { batchGet } from "../sheets/client.ts";
import { SPOOLING_LOG } from "./bobbin-log.ts";

export const PLANNING_RANGE = "'Production Planning'!A1:X300";
const MACHINE = "ARM5"; // this sheet plans Armouring 5's bobbins

export type SpoolLot = { lotNo: string; machineCode: string; cableItem: string | null; armourType: string | null; armourSize: string | null; bobbinsNeeded: number; bobbinsWound: number; approved: boolean; completed: boolean; priority: number | null };

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown) => {
  const s = text(v).replace(/,/g, "");
  return s === "" || !Number.isFinite(Number(s)) ? null : Number(s);
};
const ticked = (v: unknown) => v === true || /^(true|yes|y|done|complete(d)?)$/i.test(text(v));
/** "GI STRIP 4 X 0.8" → strip; "GI WIRE 2.5" → wire. */
const armourType = (s: string) => (/strip/i.test(s) ? "Strip" : /wire/i.test(s) ? "Wire" : null);

/**
 * Columns: plan rows A plan date … H lot nos, K mark complete; lot block M lot no, N plan date, O location, P cable item,
 * Q size, R spool length, S spools required, T spools produced, U balance, V status, W manual complete, X priority.
 * Header rows and rows whose M is not a lot no. are skipped. A repeated lot no keeps its last row.
 */
export function parseSpoolLots(rows: unknown[][]): SpoolLot[] {
  const closedByPlan = new Set<string>();
  for (const r of rows)
    if (ticked(r[10]))
      for (const l of text(r[7]).split(/[,;/\s]+/).filter(Boolean)) closedByPlan.add(l.toUpperCase());
  const out = new Map<string, SpoolLot>();
  for (const r of rows) {
    const lotNo = text(r[12]).toUpperCase();
    const needed = num(r[18]);
    if (!lotNo || needed === null || /lot\s*no/i.test(lotNo)) continue;
    const size = text(r[16]) || null;
    const cable = text(r[15]) || null;
    out.set(lotNo, {
      lotNo,
      machineCode: MACHINE,
      cableItem: cable,
      armourType: armourType(`${size ?? ""} ${cable ?? ""}`),
      armourSize: size,
      bobbinsNeeded: Math.round(needed),
      bobbinsWound: Math.round(num(r[19]) ?? 0),
      approved: true, // a lot in the sheet's lot block was raised by the planner
      completed: /^complete/i.test(text(r[21])) || ticked(r[22]) || closedByPlan.has(lotNo),
      priority: num(r[23]) === null ? null : Math.round(num(r[23])!),
    });
  }
  return [...out.values()];
}

/** Replaces the lots table with the sheet's lot block (a snapshot, as documentation.md §5.1 says). */
export async function syncSpoolLots(db: PrismaClient, read: () => Promise<unknown[][]> = async () => (await batchGet(SPOOLING_LOG.id, [PLANNING_RANGE]))[0]) {
  const lots = parseSpoolLots(await read());
  if (!lots.length) throw new Error(`"${SPOOLING_LOG.name}" › Production Planning has no lots; kept the last copy`);
  await db.$transaction(async (tx) => {
    await tx.lot.deleteMany();
    await tx.lot.createMany({ data: lots });
  });
  return { lots: lots.length, open: lots.filter((l) => !l.completed).length };
}
