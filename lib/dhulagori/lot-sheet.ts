// A5 (MD rules 12-Dec-26): the Poly Park lots come from the Club & Run working sheet, tabs "Lots (Armour-wise)" and
// "Lot Orders (Armour-wise)", PL-01 … PL-11. Read only – never written to. Only the MD approves a lot (column K); the
// app never ticks it. The sheet is read by `npm run sync:polypark` and stored; the HT plan reads what was stored.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { batchGet } from "../sheets/client.ts";
import { HT_RULES } from "./ht-rules.ts";
import type { PlanLot, PlanMeta } from "./ht-plan.ts";

/** Settings key of the lots last read from the A5 sheet. */
export const PP_HT_LOTS = "pp_ht_lots";
export type SheetLots = { readAt: string | null; lots: PlanLot[]; orders: PlanMeta[]; skipped: string[]; lastError: string | null; lastTry: string };

const S = HT_RULES.lotSheet;
const cell = (v: unknown) => String(v ?? "").trim();
const LOT = /^PL-?\s*(\d+)$/i;
/** "P126Y-01037 (part 2)": a part of an order split over lots (B9). */
const PART = /\s*\(part\s*\d+\)\s*$/i;
/** Column K, counted from A. */
const APPROVED_COL = S.approvedColumn.toUpperCase().charCodeAt(0) - 65;
const ticked = (v: unknown) => v === true || /^(TRUE|YES|Y|APPROVED|✓|✔|☑)$/i.test(cell(v));
const lotOf = (row: unknown[]) => {
  for (const v of row) {
    const m = LOT.exec(cell(v));
    if (m) return { lotNo: `PL-${m[1].padStart(2, "0")}`, n: Number(m[1]) };
  }
  return null;
};

/**
 * The lots and their orders from the two tabs, by cell value, not by header: a lot row has a PL-nn cell, approval is
 * column K (A5); an order row has a PL-nn cell and a production order of the series. Lot order = PL number; order in a
 * lot = row order on the tab.
 */
export function parseLotSheet(lotRows: unknown[][], orderRows: unknown[][], series: string) {
  const lots = new Map<string, PlanLot>();
  for (const r of lotRows) {
    const l = lotOf(r);
    if (l && !lots.has(l.lotNo)) lots.set(l.lotNo, { lotNo: l.lotNo, runOrder: l.n, approvedByMd: ticked(r[APPROVED_COL]) });
  }
  const order = new RegExp(`^${series}-\\d+$`, "i");
  const orders: PlanMeta[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  const inLot = new Map<string, number>();
  orderRows.forEach((r, i) => {
    const l = lotOf(r);
    if (!l) return;
    const raw = r.map(cell).find((v) => order.test(v.replace(PART, "")));
    if (!raw) return void skipped.push(`Row ${i + 1}: ${l.lotNo} without a ${series} production order`);
    const po = raw.replace(PART, "");
    // B9: a large order split over lots ("P126Y-01037 (part 2)") is planned with its first lot; the other parts are listed.
    if (seen.has(po.toUpperCase())) return void skipped.push(PART.test(raw) ? `${raw} in ${l.lotNo}: planned with its first lot` : `Row ${i + 1}: ${po} is in a lot already`);
    seen.add(po.toUpperCase());
    const n = (inLot.get(l.lotNo) ?? 0) + 1;
    inLot.set(l.lotNo, n);
    orders.push({ prodOrder: po.toUpperCase(), lotNo: l.lotNo, runOrderInLot: n });
    if (!lots.has(l.lotNo)) skipped.push(`Row ${i + 1}: ${l.lotNo} is not on the "${S.lotsTab}" tab`);
  });
  return { lots: [...lots.values()].sort((a, b) => a.runOrder - b.runOrder), orders, skipped };
}

/** Reads the sheet and stores it; on a failed read the lots read last stay, with the error. */
export async function syncLotSheet(db: Pick<PrismaClient, "setting">, series: string, now = new Date()) {
  const prev = (await db.setting.findUnique({ where: { key: PP_HT_LOTS } }))?.value as SheetLots | undefined;
  let value: SheetLots;
  try {
    const [lotRows, orderRows] = await batchGet(S.id, [`'${S.lotsTab}'!A1:Z500`, `'${S.ordersTab}'!A1:Z3000`]);
    value = { readAt: now.toISOString(), ...parseLotSheet(lotRows, orderRows, series), lastError: null, lastTry: now.toISOString() };
  } catch (e) {
    value = { readAt: prev?.readAt ?? null, lots: prev?.lots ?? [], orders: prev?.orders ?? [], skipped: prev?.skipped ?? [], lastError: (e as Error).message.slice(0, 300), lastTry: now.toISOString() };
  }
  const json = JSON.parse(JSON.stringify(value));
  await db.setting.upsert({
    where: { key: PP_HT_LOTS },
    create: { key: PP_HT_LOTS, value: json, description: `Poly Park lots read from the Club & Run working sheet (A5, read only): ${S.title}`, updatedBy: "sync" },
    update: { value: json, updatedBy: "sync" },
  });
  return { lots: value.lots.length, approved: value.lots.filter((l) => l.approvedByMd).length, orders: value.orders.length, skipped: value.skipped.length, error: value.lastError };
}
