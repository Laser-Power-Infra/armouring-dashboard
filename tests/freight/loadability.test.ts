// Truck loadability of DIs (Puja, 21-Dec-26): lib/freight/loadability.ts (pure) and its Ready to ship reader.
import { expect, test } from "vitest";
import { bookingFlag, planLoadability, perTruckDrums, type CapacityRow, type LoadLine } from "../../lib/freight/loadability.ts";
import { _test } from "../../lib/freight/loadability-data.ts";

const SIZE = "DRUM - 36 X 14 X 23 X 2";
const cap: CapacityRow[] = [
  { drum_code: `WOODEN|${SIZE}`, vehicle_type: "TRUCK-10MT", max_drums: 24 },
  { drum_code: `WOODEN|${SIZE}`, vehicle_type: "TRUCK-12MT", max_drums: 28 },
];
const line = (o: Partial<LoadLine> = {}): LoadLine => ({
  id: "a", diNo: "D1Y-1", place: "KUSHTIA", drums: 24, drumSize: SIZE, cableKgPerDrum: 300, tareKgPerDrum: 0, weightSource: "production", ...o,
});

test("drums per truck: the lower of space and weight; no weight = space only", () => {
  expect(perTruckDrums(24, 10, 500)).toEqual({ perTruck: 20, weightBound: true, weightKnown: true });
  expect(perTruckDrums(24, 10, 300)).toEqual({ perTruck: 24, weightBound: false, weightKnown: true });
  expect(perTruckDrums(24, 10, null)).toEqual({ perTruck: 24, weightBound: false, weightKnown: false });
});

test("one DI alone: smallest vehicle that needs fewest trucks, weight limits the drums", () => {
  const r = planLoadability([line({ cableKgPerDrum: 1000 })], cap);
  // 1 t a drum: 10 on the 10 t truck (3 trucks for 24), 12 on the 12 t truck (2 trucks)
  expect(r.lines.get("a")).toMatchObject({ trucksAlone: 2, aloneVehicle: "TRUCK-12MT", flags: [] });
  expect(r.pools[0]).toMatchObject({ vehicle: "TRUCK-12MT", trucks: 2, share: 2 });
});

test("DIs of different parties to the same place share trucks; no place = pooled only within its own DI", () => {
  const two = planLoadability([line({ id: "a", drums: 12 }), line({ id: "b", diNo: "D1Y-2", drums: 12 })], cap);
  expect(two.pools).toHaveLength(1);
  expect(two.pools[0]).toMatchObject({ trucks: 1, vehicle: "TRUCK-10MT", diNos: ["D1Y-1", "D1Y-2"], fillPct: 100 });
  expect(two.lines.get("a")!.trucksAlone).toBe(1);
  const apart = planLoadability([line({ id: "a", drums: 12, place: null }), line({ id: "b", diNo: "D1Y-2", drums: 12, place: null })], cap);
  expect(apart.pools).toHaveLength(2);
  expect(apart.lines.get("a")!.flags).toContain("PLACE UNKNOWN");
});

test("lines of one DI with no place known share trucks; another DI's lines do not join them", () => {
  const r = planLoadability([
    line({ id: "a", drums: 12, place: null }), line({ id: "b", drums: 12, place: null }), line({ id: "c", diNo: "D1Y-2", drums: 12, place: null }),
  ], cap);
  expect(r.pools).toHaveLength(2);
  const own = r.pools.find((p) => p.lineIds.includes("a"))!;
  expect(own).toMatchObject({ lineIds: ["a", "b"], diNos: ["D1Y-1"], trucks: 1, fillPct: 100 });
  expect(r.lines.get("a")!.flags).toContain("PLACE UNKNOWN");
});

test("the requisition's truck type is used when it takes every line", () => {
  const r = planLoadability([line({ requestedType: "TRUCK-12MT", drums: 20 })], cap);
  expect(r.pools[0].vehicle).toBe("TRUCK-12MT");
});

test("nothing is guessed: no weight, no size, no capacity figure, tare missing are flagged", () => {
  const f = (o: Partial<LoadLine>) => planLoadability([line(o)], cap).lines.get("a")!;
  expect(f({ cableKgPerDrum: null, weightSource: null }).flags).toContain("NO WEIGHT");
  expect(f({ cableKgPerDrum: null, weightSource: null }).trucksAlone).toBe(1); // space limit alone: 24 of 24
  expect(f({ tareKgPerDrum: null, weightSource: "bom" }).flags).toContain("CABLE WEIGHT ONLY");
  expect(f({ drumSize: null }).flags).toContain("NO DRUM SIZE");
  expect(f({ drumSize: "DRUM - 99 X 14 X 23 X 2" }).flags).toContain("NO CAPACITY FIGURE");
  expect(f({ drums: null }).flags).toContain("NO DRUMS");
  expect(f({ drumSize: null }).trucksAlone).toBeNull();
});

test("a pool with an uncomputable line reports it as left out", () => {
  const r = planLoadability([line({ id: "a", drums: 12 }), line({ id: "b", diNo: "D1Y-2", drums: null })], cap);
  expect(r.pools[0].left).toEqual(["b"]);
  expect(r.pools[0].trucks).toBe(1);
});

test("trucks asked for against trucks needed is advice: under- and over-booked", () => {
  expect([bookingFlag(3, 2), bookingFlag(2, 3), bookingFlag(2, 2), bookingFlag(null, 2), bookingFlag(2, null)]).toEqual(["UNDER-BOOKED", "OVER-BOOKED", null, null, null]);
});

test("DI qty in km; metres divided; any other unit is not a cable length", () => {
  expect([_test.kmOf(12, "KM"), _test.kmOf(12, "KMS"), _test.kmOf(12000, "MTR"), _test.kmOf(5, "NOS")]).toEqual([12, 12, 12, null]);
  expect(_test.place("Kushtia,  Bangladesh")).toBe("KUSHTIA BANGLADESH");
});

// ----------------------------------------------------------------------------- the Ready to ship reader, with the database faked by SQL text
import { readyLoadability } from "../../lib/freight/loadability-data.ts";
import type { ReadyRow, Requisition } from "../../lib/tender/logistics.ts";

const row = (o: Partial<ReadyRow>): ReadyRow => ({
  rowId: "D1Y-1|IT1|C1|1", itemCode: "IT1", diNo: "D1Y-1", diDate: "2026-12-20", daysSinceDi: 1, party: "P1", item: "CABLE", contract: "C1", freightBasis: "FOR", who: "Laser", source: "contract",
  diQty: 12, balance: 12, um: "KM", reqNo: "", requisitionBy: "", fo: "", truckNeeded: "", bookBy: "", gap: "", ...o,
});
const req = (o: Partial<Requisition>): Requisition => ({
  company: "LP", reqNo: "LP-1", loading: "DHULAGORI", unloading: "Kushtia", trucks: "1", truckType: "TRUCK-10MT", urgency: "", status: "PENDING", reqDate: "2026-12-22", reqDateText: "22-Dec-2026",
  requisitionBy: "", diNos: [], party: "P1", items: "", drums: "", weightMt: "", fo: "", loadingAddress: "", unloadingAddress: "", drumType: "", drumSize: "", weightPerDrumKg: "", dalaLengthFt: "", ...o,
});
const fake = (allotted = 0) => ({
  $queryRaw: async (strings: TemplateStringsArray) => {
    const sql = strings.join("?");
    if (sql.includes("FROM mc_boms")) return [{ contract_no: "C1", item_code: "IT1", bom_id: "B1", drum_name: SIZE, packing_m: 500 }, { contract_no: "C2", item_code: "IT1", bom_id: "B1", drum_name: SIZE, packing_m: 500 }];
    if (sql.includes("non_chain_bom_lines")) return [{ bom_id: "B1", kg: 400 }]; // 400 kg a km, 0.5 km a drum: 200 kg a drum
    if (sql.includes("STD DRUM MAP")) return [];
    if (sql.includes("STD DRUM COST")) return [];
    if (sql.includes("FROM drums_per_truck")) return cap;
    if (sql.includes("fd_allotment")) return allotted ? [{ req_no: "LP-1", trucks: allotted }] : [];
    throw new Error(`unexpected query: ${sql}`);
  },
});

test("Ready to ship: drums from the MC BOM packing length, BOM weight, same place pooled across parties, trucks asked and allotted", async () => {
  const rows = [row({}), row({ rowId: "D1Y-2|IT1|C2|1", diNo: "D1Y-2", contract: "C2", party: "P2" })];
  const reqs = new Map([["D1Y-1", [req({ diNos: ["D1Y-1"] })]], ["D1Y-2", [req({ reqNo: "LP-2", diNos: ["D1Y-2"], trucks: "1", party: "P2" })]]]);
  const out = await readyLoadability(fake(2) as never, rows, reqs);
  const a = out.get(rows[0].rowId)!;
  // 12 km / 0.5 km = 24 drums; 200 kg a drum cable only (empty drum weight is in no table): 4.8 t, 24 by space on the 10 t truck
  expect(a).toMatchObject({ drums: 24, grossT: 4.8, weightFrom: "Actual BOM", trucksAlone: 1, trucksPool: 2, trucksAsked: 2, trucksAllotted: 2, trucksDiff: 0, loadFlag: "CABLE WEIGHT ONLY" });
  expect(a.loadWorkings).toContain("24 drum(s)");
  expect(a.loadWorkings).toContain("D1Y-2");
  expect(out.get(rows[1].rowId)).toMatchObject({ trucksPool: 2 });
});

test("Ready to ship: no requisition = no place, nothing to compare; DI qty not in km = no drums", async () => {
  const rows = [row({}), row({ rowId: "D1Y-3|IT1|C1|2", diNo: "D1Y-3", um: "NOS" })];
  const out = await readyLoadability(fake() as never, rows, undefined);
  expect(out.get(rows[0].rowId)).toMatchObject({ trucksPool: 1, trucksAsked: null, trucksAllotted: null, trucksDiff: null });
  expect(out.get(rows[0].rowId)!.loadWorkings).toContain("PLACE UNKNOWN");
  expect(out.get(rows[1].rowId)).toMatchObject({ drums: null, trucksPool: null, loadFlag: "NO DRUMS" });
});

test("Ready to ship: trucks asked fewer than needed is under-booked", async () => {
  const rows = [row({ diQty: 60 })]; // 120 drums, 5 trucks of 24
  const out = await readyLoadability(fake() as never, rows, new Map([["D1Y-1", [req({ diNos: ["D1Y-1"], trucks: "2" })]]]));
  expect(out.get(rows[0].rowId)).toMatchObject({ drums: 120, trucksPool: 5, trucksAsked: 2, trucksDiff: -3, loadFlag: "UNDER-BOOKED" });
});

test("Ready to ship: the transporter's allotment, not the trucks asked, is what is compared with our trucks", async () => {
  const rows = [row({ diQty: 60 })]; // 5 trucks needed; 5 asked, 4 allotted
  const out = await readyLoadability(fake(4) as never, rows, new Map([["D1Y-1", [req({ diNos: ["D1Y-1"], trucks: "5" })]]]));
  expect(out.get(rows[0].rowId)).toMatchObject({ trucksPool: 5, trucksAsked: 5, trucksAllotted: 4, trucksDiff: -1 });
});
