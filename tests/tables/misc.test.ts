import { describe, expect, it } from "vitest";
import { capacityRows, checkDayRows, checkRows, conductorJobRows, deliveryRows, doneNoLotRows, heldRows, inboxCheckRows, MISC_TABLES, ON_TIME } from "../../lib/tables/defs-misc";

type Any = never;
const scope = (machine: string) => ({ machine, since: new Date(), key: "" });

describe("misc tables", () => {
  it("dg tables give Kharagpur no rows", async () => {
    for (const name of ["dg-capacity", "dg-check", "dg-check-days", "dg-conductor-rules", "dg-conductor-jobs"] as const) expect(await MISC_TABLES[name].rows(scope("KGP"))).toEqual([]);
  });

  it("club tables and connectors give an unknown plant no rows", async () => {
    for (const name of ["club-delivery", "club-inbox-checks", "club-held", "club-done-no-lot", "connectors"] as const) expect(await MISC_TABLES[name].rows(scope("ADMIN"))).toEqual([]);
  });

  it("admin tables are for admins only", () => {
    expect(MISC_TABLES["admin-users"].roles).toEqual(["admin"]);
    expect(MISC_TABLES["admin-assistant"].roles).toEqual(["admin"]);
    expect(MISC_TABLES["sfg-sources"].roles).toEqual(["admin"]);
  });

  it("capacity: the MD's figure once confirmed, the ERP estimate until then, nothing without enough data", () => {
    const cap = (enough: boolean) => ({ workingDays: enough ? 30 : 3, average: 10, median: 9, best: { day: "2026-11-02", qty: 14 }, enough });
    const at = new Date("2026-12-01T10:00:00Z");
    const m = {
      code: "G1",
      name: "EXTRUDER NO-1",
      series: "EXTRUDER",
      plant: "P0006",
      caps: [
        { um: "KM", cap: cap(true), normal: 9, confirm: null, inUse: null },
        { um: "KG", cap: cap(true), normal: 9, confirm: { confirmed: true, by: "md", at, note: "seen", value: 12, basis: "best" }, inUse: { value: 12, basis: "best" } },
        { um: "MTR", cap: cap(false), normal: null, confirm: null, inUse: null },
      ],
    };
    const [a, b, c] = capacityRows([m as Any]);
    expect(a).toMatchObject({ key: "G1|KM", inUse: 9, inUseFrom: "ERP estimate", md: "Not confirmed", confirmed: false, best: 14, bestDay: "2026-11-02" });
    expect(b).toMatchObject({ inUse: 12, inUseFrom: "MD confirmed: best day", md: "Confirmed", by: "md", at: at.toISOString(), reason: "seen", confirmed: true });
    expect(c).toMatchObject({ average: null, best: null, inUse: null, inUseFrom: null, estimate: "Not enough data", enough: false });
  });

  it("ERP vs Grid: result per machine and a gap per day", () => {
    const g = { key: "k", name: "MST-1", plant: "P0006", machine: {} as Any, gridKm: 5, erpKm: 4, differ: 1, days: [{ day: "2026-12-01", erp: 4, grid: 5, differs: true }, { day: "2026-12-02", erp: null, grid: 0, differs: false }] };
    expect(checkRows([g, { ...g, key: "n", machine: null, erpKm: null }])).toMatchObject([
      { result: "Differs", erpMachine: true },
      { result: "Not compared", erpMachine: false },
    ]);
    expect(checkDayRows([g])).toEqual([
      { key: "k|2026-12-01", machine: "MST-1", plant: "P0006", day: "2026-12-01", erp: 4, grid: 5, gap: 1, differs: "Differs" },
      { key: "k|2026-12-02", machine: "MST-1", plant: "P0006", day: "2026-12-02", erp: null, grid: 0, gap: null, differs: null },
    ]);
  });

  it("conductor jobs: a machine or a code, never both", () => {
    const j = { prodOrder: "P1", item: "AL 7/2.5", fgType: null, itemType: "STRANDED_AL", strands: 7, sqmm: 35, balance: 2.5, unit: "KM", allowed: [], machine: null, code: "NO RULE - MD TO GIVE", why: "" };
    expect(conductorJobRows([j])).toEqual([{ key: "P1|AL 7/2.5", prodOrder: "P1", item: "AL 7/2.5", itemType: "Stranded al", strands: 7, sqmm: 35, balance: 2.5, unit: "KM", allowed: null, machine: null, code: "NO RULE - MD TO GIVE" }]);
  });

  it("delivery plan: run order of the lots, stock orders left out, lateness and moved days", () => {
    const o = (prodOrder: string, lotNo: string | null, runOrderInLot: number, extra = {}) => ({ prodOrder, lotNo, runOrderInLot, party: "X", cable: "C", supplyFrom: null, customerDate: null, ...extra });
    const orders = [o("A", "L2", 1, { customerDate: new Date("2026-12-10T00:00:00Z") }), o("B", "L1", 2), o("C", "L1", 1), o("S", "L1", 0, { supplyFrom: "Dead stock" })];
    const eta = (fgReady: string | null) => ({ fgReady, conductorEnd: null, armouringEnd: null, estimated: false, note: null });
    const profile = { product: "Cable", leftKm: 3, pending: "Armouring" };
    const d = {
      orders,
      profiles: new Map(orders.map((x) => [x.prodOrder, profile])),
      etas: new Map([["A", eta("2026-12-20")], ["B", eta("2026-12-05")], ["C", eta(null)], ["S", eta(null)]]),
      drums: [{ prodOrder: "A", drumSize: "Size not known", late: false }],
      prev: new Map([["B", "2026-12-03"]]),
      views: [{ lotNo: "L1", runOrder: 1 }, { lotNo: "L2", runOrder: 2 }],
    };
    const rows = deliveryRows(d as Any);
    expect(rows.map((r) => r.prodOrder)).toEqual(["C", "B", "A"]);
    expect(rows[1]).toMatchObject({ moved: 2, gap: null, onTime: null, drums: null });
    expect(rows[2]).toMatchObject({ customerDate: "2026-12-10", gap: 10, onTime: ON_TIME.late, drums: "Size not known" });
  });

  it("held and done-in-no-lot lists", () => {
    const orders = [
      { prodOrder: "H", lotNo: null, onHold: true, party: "p", cable: "c", supplyFrom: null },
      { prodOrder: "D", lotNo: null, onHold: false, party: "p", cable: "c", supplyFrom: null },
      { prodOrder: "L", lotNo: "L1", onHold: true, party: "p", cable: "c", supplyFrom: null },
    ];
    const profiles = new Map([["D", { pending: "Done" }], ["H", { pending: "Armouring" }]]);
    expect(heldRows({ orders } as Any)).toEqual([{ prodOrder: "H", party: "p", cable: "c" }]);
    expect(doneNoLotRows({ orders, profiles } as Any)).toEqual([{ prodOrder: "D", party: "p", cable: "c" }]);
  });

  it("inbox checks: an unknown order has none", () => {
    expect(inboxCheckRows({ orders: [], profiles: new Map(), views: [], etas: new Map() } as Any, "X")).toEqual([]);
  });
});
