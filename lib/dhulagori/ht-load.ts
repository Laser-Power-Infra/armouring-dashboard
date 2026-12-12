// The Poly Park HT plan as the page and its tables read it: the HT input the Poly Park sync stored from a fresh SFG read
// (A4), the Club & Run lots of the plant (approved by MD, I6), and the wire / strip counts the MD filled.
import { dbFor } from "../db.ts";
import { plantToday, ppCounts } from "../club/load.ts";
import { PP_HT_ALL_LOTS, PP_HT_INPUT, planHt, type HtInput, type HtPlan } from "./ht-plan.ts";

export type HtLoad = { plan: HtPlan | null; allLots: boolean; lots: { total: number; approved: number }; pulledAt: string | null };

let memo: { key: string; value: HtLoad } | null = null;

/** Worked out per request from small reads; the same inputs give the same plan, kept until any of them changes. */
export async function loadHtPlan(now = new Date()): Promise<HtLoad> {
  const db = dbFor("dhulagori");
  const [inp, lots, orders, counts, all] = await Promise.all([
    db.setting.findUnique({ where: { key: PP_HT_INPUT }, select: { value: true, updatedAt: true } }),
    db.kgpLot.findMany({ select: { lotNo: true, runOrder: true, approvedByMd: true } }),
    db.kgpOrder.findMany({ select: { prodOrder: true, lotNo: true, runOrderInLot: true } }),
    ppCounts(db),
    db.setting.findUnique({ where: { key: PP_HT_ALL_LOTS }, select: { value: true } }),
  ]);
  const allLots = (all?.value as { on?: boolean } | null)?.on === true;
  const d0 = plantToday(now);
  const base = { allLots, lots: { total: lots.length, approved: lots.filter((l) => l.approvedByMd).length } };
  if (!inp) return { ...base, plan: null, pulledAt: null };
  const input = inp.value as unknown as HtInput;
  const key = JSON.stringify([inp.updatedAt, lots, orders, counts, allLots, d0]);
  if (memo?.key === key) return memo.value;
  const value: HtLoad = { ...base, pulledAt: input.pulledAt, plan: planHt({ input, lots, orders, counts, allLots, d0 }) };
  memo = { key, value };
  return value;
}
