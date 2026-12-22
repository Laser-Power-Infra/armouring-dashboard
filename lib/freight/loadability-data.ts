// Truck loadability of the DIs on Logistics > Ready to ship (Puja, 21-Dec-26), read from tables the app already has:
//   drums    = DI qty (km) / length per drum: the contract line's MC BOM packing length (mc_boms), else the item's STD DRUM MAP length
//   drum     = the MC BOM's drum (mc_boms.drum_name), else the STD DRUM MAP drum's size (STD DRUM COST)
//   weight   = actual BOM: the non-chain BOM's kg per km (non_chain_bom_lines, unit KG) x km per drum. Production weight of the drums
//              is first in the order but no table of it exists yet (ProductionWeights below): none is guessed, and the requisition's
//              "approx" weight is not used. The empty drum's weight is in no table either, so a gross weight is "cable only", flagged.
//   capacity = drums_per_truck (DRUMS PER TRUCK MASTER), the same table the costing's freight uses
//   place    = the unloading area of the requisition that names the DI; none = pooled with the lines of its own DI only
//   trucks asked for = the requisition(s) of the pool; trucks allotted = the freight auction's allotments (fd_allotment) of those requisitions.
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { ReadyRow, Requisition, SfgRow } from "../tender/logistics.ts";
import { bookingFlag, explain, planLoadability, type CapacityRow, type LoadFlag, type LoadLine, type WeightSource } from "./loadability.ts";

type Db = Pick<PrismaClient, "$queryRaw">;

/** The columns Ready to ship gets (lib/tables/defs-tender.ts "tq-log-ready"). */
export interface LoadCols {
  drums: number | null;
  grossT: number | null;
  trucksAlone: number | null;
  trucksPool: number | null;
  poolFill: number | null;
  trucksAsked: number | null;
  trucksAllotted: number | null;
  /** Trucks booked (the transporter's allotment, else the trucks asked for) minus the trucks we work out; negative = under-booked. Null = nothing booked to compare. */
  trucksDiff: number | null;
  loadFlag: string;
  weightFrom: string;
  loadWorkings: string;
}

/** Production weight of the drums on a DI, kg a drum with its drum, when it is recorded somewhere. No source is connected yet: always null. */
export type ProductionWeights = (diNo: string, itemCode: string) => { kgPerDrum: number } | null;
const NO_PRODUCTION_WEIGHT: ProductionWeights = () => null;

/** Most serious first. */
const SEVERITY = ["UNDER-BOOKED", "NO CAPACITY FIGURE", "NO DRUM SIZE", "NO DRUMS", "NO WEIGHT", "OVER-BOOKED", "CABLE WEIGHT ONLY", "PLACE UNKNOWN"] as const;
const key = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "").toUpperCase();
const place = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim() || null;
const num = (v: unknown) => Number(String(v ?? "").replace(/,/g, "")) || 0;
const trucksOf = (r: Requisition) => Math.max(1, Math.min(99, parseInt(r.trucks, 10) || 1));

/** DI qty in km: KM / KMS as written, M / MTR divided by 1000; any other unit is not a cable length (null). */
export function kmOf(qty: number, um: string): number | null {
  const u = um.trim().toUpperCase();
  return /^KMS?$/.test(u) ? qty : /^(M|MTR|MTRS|METER|METRE)S?$/.test(u) ? qty / 1000 : null;
}

interface Facts { itemCode: string; contractNo: string; kmPerDrum: number | null; drumSize: string | null; bomId: string | null; kgPerKm: number | null; lengthFrom: string }

/** The drum and cable facts of each contract line, from the MC BOM, the non-chain BOM lines and the STD DRUM MAP. */
async function factsFor(db: Db, pairs: { contractNo: string; itemCode: string }[]): Promise<Map<string, Facts>> {
  const out = new Map<string, Facts>();
  if (!pairs.length) return out;
  const contracts = [...new Set(pairs.map((p) => key(p.contractNo)))], items = [...new Set(pairs.map((p) => key(p.itemCode)))];
  const boms = await db.$queryRaw<{ contract_no: string; item_code: string; bom_id: string; drum_name: string | null; packing_m: number | null }[]>`
    SELECT contract_no, item_code, bom_id, drum_name, packing_m FROM mc_boms
    WHERE upper(replace(contract_no, ' ', '')) = ANY(${contracts}::text[]) AND upper(replace(item_code, ' ', '')) = ANY(${items}::text[])`;
  const bomIds = [...new Set(boms.map((b) => b.bom_id))];
  const kg = bomIds.length
    ? await db.$queryRaw<{ bom_id: string; kg: number }[]>`SELECT bom_id, sum(qty)::float8 AS kg FROM non_chain_bom_lines WHERE bom_id = ANY(${bomIds}::text[]) AND upper(btrim(um)) IN ('KG', 'KGS') GROUP BY bom_id`
    : [];
  const kgOf = new Map(kg.map((r) => [r.bom_id, r.kg]));
  const std = await db.$queryRaw<{ code: string; drum: string | null; len: string | null }[]>`
    SELECT upper(btrim(data->>'ITEM CODE')) AS code, data->>'DRUM CODE' AS drum, coalesce(data->>'STD LENGTH (M)', data->>'STD LENGTH') AS len FROM sheet_snapshot
    WHERE sheet_key = 'CIRCULARS' AND tab_name = 'STD DRUM MAP' AND upper(btrim(data->>'ITEM CODE')) = ANY(${items}::text[])`;
  const sizes = await db.$queryRaw<{ code: string; size: string | null }[]>`
    SELECT btrim(data->>'DRUM CODE') AS code, data->>'DRUM SIZE' AS size FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = 'STD DRUM COST'`;
  const sizeOf = new Map(sizes.map((s) => [s.code, s.size]));
  const bomOf = new Map(boms.map((b) => [`${key(b.contract_no)}|${key(b.item_code)}`, b]));
  const stdOf = new Map(std.map((s) => [s.code, s]));
  for (const p of pairs) {
    const b = bomOf.get(`${key(p.contractNo)}|${key(p.itemCode)}`), s = stdOf.get(key(p.itemCode));
    const packing = b?.packing_m && b.packing_m > 0 ? b.packing_m : null, stdLen = num(s?.len) || null;
    out.set(`${key(p.contractNo)}|${key(p.itemCode)}`, {
      itemCode: p.itemCode, contractNo: p.contractNo, kmPerDrum: packing ? packing / 1000 : stdLen ? stdLen / 1000 : null,
      lengthFrom: packing ? "MC BOM packing length" : stdLen ? "STD DRUM MAP length" : "",
      drumSize: b?.drum_name?.trim() || (s?.drum ? sizeOf.get(s.drum.trim()) ?? null : null), bomId: b?.bom_id ?? null, kgPerKm: b ? kgOf.get(b.bom_id) ?? null : null,
    });
  }
  return out;
}

/**
 * Loadability columns for each Ready to ship row, keyed by the row's id (`rowId`). DB reads: the MC BOM, the non-chain BOM lines, the STD DRUM
 * MAP, drums_per_truck, and the freight auction's allotments. `reqByDi`: requisitions by DI (lib/tender/logistics.ts). null = the truck
 * sheet was never copied: no place and no trucks asked for, so nothing is pooled or compared.
 */
export async function readyLoadability(db: Db, rows: ReadyRow[], reqByDi: Map<string, Requisition[]> | undefined, production: ProductionWeights = NO_PRODUCTION_WEIGHT): Promise<Map<string, LoadCols>> {
  const out = new Map<string, LoadCols>();
  if (!rows.length) return out;
  const [facts, capacity] = await Promise.all([
    factsFor(db, rows.map((r) => ({ contractNo: r.contract, itemCode: r.itemCode }))),
    db.$queryRaw<CapacityRow[]>`SELECT drum_code, vehicle_type, max_drums FROM drums_per_truck`,
  ]);
  const reqsOf = (r: ReadyRow) => reqByDi?.get(r.diNo.toUpperCase()) ?? [];
  const lines = rows.map((r): LoadLine & { drumsNote: string; weightNote: string } => {
    const f = facts.get(`${key(r.contract)}|${key(r.itemCode)}`);
    const km = kmOf(r.diQty, r.um);
    const drums = km != null && f?.kmPerDrum ? Math.ceil(Math.round((km / f.kmPerDrum) * 100) / 100) : null;
    const prod = production(r.diNo, r.itemCode);
    const bomKg = f?.kgPerKm && f.kmPerDrum ? f.kgPerKm * f.kmPerDrum : null;
    const source: WeightSource | null = prod ? "production" : bomKg ? "bom" : null;
    const reqs = reqsOf(r);
    return {
      id: r.rowId, diNo: r.diNo, place: place(reqs.map((q) => q.unloading).find(Boolean)), drums, drumSize: f?.drumSize ?? null,
      // a production weight already holds the drum; the BOM's is the cable alone
      cableKgPerDrum: prod?.kgPerDrum ?? bomKg, tareKgPerDrum: prod ? 0 : null, weightSource: source,
      requestedType: reqs.map((q) => q.truckType.trim().toUpperCase()).find(Boolean) ?? null,
      drumsNote: km == null ? `DI qty unit ${r.um || "unknown"} is not km` : f?.kmPerDrum ? `${Math.round(km * 1000) / 1000} km / ${Math.round(f.kmPerDrum * 1000) / 1000} km a drum, ${f.lengthFrom}` : "no length per drum in the MC BOM or STD DRUM MAP",
      weightNote: f?.bomId ? `BOM ${f.bomId}${f.kgPerKm ? `: ${Math.round(f.kgPerKm)} kg/km` : ": no kg lines"}` : "no MC BOM for this contract line",
    };
  });
  const plan = planLoadability(lines, capacity);

  // trucks asked for and allotted, per pool: each requisition once
  const reqNos = [...new Set(rows.flatMap((r) => reqsOf(r).map((q) => q.reqNo.toUpperCase())))];
  const allotted = reqNos.length
    ? await db.$queryRaw<{ req_no: string; trucks: number }[]>`
        SELECT l.req_no, sum(a.trucks)::int AS trucks FROM fd_load l JOIN fd_allotment a ON a.load_id = l.id WHERE a.cancelled_at IS NULL AND l.req_no = ANY(${reqNos}::text[]) GROUP BY l.req_no`
    : [];
  const allottedOf = new Map(allotted.map((a) => [a.req_no, a.trucks]));
  const byId = new Map(rows.map((r) => [r.rowId, r]));
  const poolReqs = plan.pools.map((p) => {
    const reqs = new Map<string, Requisition>();
    for (const id of p.lineIds) for (const q of reqsOf(byId.get(id)!)) reqs.set(q.reqNo.toUpperCase(), q);
    return reqs;
  });

  for (const l of lines) {
    const res = plan.lines.get(l.id)!, pool = plan.pools[res.poolIndex], reqs = poolReqs[res.poolIndex];
    const asked = reqs.size ? [...reqs.values()].reduce((a, q) => a + trucksOf(q), 0) : null;
    const got = reqs.size && [...reqs.keys()].some((k) => allottedOf.has(k)) ? [...reqs.keys()].reduce((a, k) => a + (allottedOf.get(k) ?? 0), 0) : null;
    // advice only: trucks asked for are compared with ours, the transporter's allotment is shown beside them and never overridden
    const flags: (LoadFlag | "UNDER-BOOKED" | "OVER-BOOKED")[] = [...res.flags];
    const bf = bookingFlag(pool.left.length ? null : pool.trucks, asked);
    if (bf) flags.push(bf);
    // booked = what the transporter allotted, else what the requisition asked for; a pool with a line left out has no trucks figure to compare
    const booked = got ?? asked;
    out.set(l.id, {
      drums: res.drums, grossT: res.grossT, trucksAlone: res.trucksAlone, trucksPool: pool.trucks, poolFill: pool.fillPct, trucksAsked: asked, trucksAllotted: got,
      trucksDiff: booked != null && !pool.left.length && pool.trucks != null ? booked - pool.trucks : null,
      // one badge per cell: the most serious flag; all of them are in the workings
      loadFlag: SEVERITY.find((f) => flags.includes(f)) ?? "", weightFrom: res.weightSource ? (res.weightSource === "production" ? "Production weight" : "Actual BOM") : "",
      loadWorkings: explain(l, res, pool, { drumsNote: l.drumsNote, weightNote: l.weightNote }) + (flags.length ? `. Flags: ${flags.join(", ")}` : ""),
    });
  }
  return out;
}

export const _test = { kmOf, place, key };
export type { SfgRow };
