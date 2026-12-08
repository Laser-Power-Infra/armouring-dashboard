import { describe, expect, it } from "vitest";
import { freeStock, offerPlan, type McStock, type PlanLine } from "../../lib/sales/offer-plan.ts";
import type { Chain, PlantOrder } from "../../lib/sales/status.ts";

const today = new Date("2026-12-08T00:00:00Z");
const line = (o: Partial<PlanLine>): PlanLine => ({
  contractNo: "S426Y-00001", slno: 1, party: "WBSEDCL", poNo: null, owner: "A", itemCode: "FG1", itemName: "Cable", um: "KM",
  qtyOrdered: 10, qtyOffered: 0, qtyInspected: 0, qtyDi: 0, qtyBilled: 0, rateType: "FIRM", pvType: null, planSchedule: null, deliveryTerms: null, rate: 500_000, ...o,
});
const mc = (o: Partial<McStock>): McStock => ({ mcNo: "L126Y-00001", slno: 1, contractNo: "S426Y-00001", itemCode: "FG1", qty: 10, qtyOffered: 0, qtyBilled: 0, stock: 0, ...o });
const chainWith = (mcs: McStock[], prod: string[] = []): Chain => ({
  mcs: mcs.map((m) => ({ mcNo: m.mcNo, slno: m.slno, contractNo: m.contractNo, itemCode: m.itemCode, stock: m.stock })),
  prodOrders: prod.map((p) => ({ prodOrder: p, mcNo: "L126Y-00001", contractNo: "S426Y-00001", fgItemCode: "FG1" })),
  offers: [], requests: [], inspections: [],
});
const plant = (kmLeft: number) => new Map<string, PlantOrder>([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Sheathing", kmLeft }]]);
const eta = (d: string | null) => new Map<string, Date | null>([["P726Y-00001", d ? new Date(`${d}T00:00:00Z`) : null]]);

describe("freeStock", () => {
  it("takes offered but unbilled qty off the MC stock", () => {
    expect(freeStock(mc({ qty: 3.45, qtyOffered: 3.45, qtyBilled: 0, stock: 3.395 }))).toBe(0);
    expect(freeStock(mc({ qtyOffered: 4, qtyBilled: 1, stock: 5 }))).toBe(2);
  });
});

describe("offerPlan", () => {
  it("offers the full contract from stock plus what is ready by the inspection day", () => {
    const mcs = [mc({ stock: 6 })];
    const [c] = offerPlan([line({})], chainWith(mcs, ["P726Y-00001"]), mcs, plant(5), eta("2026-12-14"), today);
    expect(c.verdict).toBe("Raise full offer");
    expect([c.fromStock, c.fromProduction, c.offer, c.short]).toEqual([6, 4, 10, 0]);
    expect(c.offerValue).toBe(5_000_000);
  });

  it("does not count production ready after the inspection day", () => {
    const mcs = [mc({ stock: 6 })];
    const [c] = offerPlan([line({ rate: 2_000_000 })], chainWith(mcs, ["P726Y-00001"]), mcs, plant(5), eta("2026-12-16"), today);
    expect(c.fromProduction).toBe(0);
    expect(c.partAllowed).toBe(true); // 10 km × ₹20 lakh = ₹2 Cr
    expect(c.verdict).toBe("Raise part offer");
    expect(c.short).toBe(4);
  });

  it("makes a contract under ₹1 Cr wait for its full qty", () => {
    const mcs = [mc({ stock: 6 })];
    const [c] = offerPlan([line({})], chainWith(mcs), mcs, new Map(), new Map(), today);
    expect(c.value).toBe(5_000_000);
    expect(c.verdict).toBe("Wait: full qty needed");
  });

  it("needs every open line of a small contract in full", () => {
    const mcs = [mc({ stock: 10 }), mc({ slno: 2, itemCode: "FG2", stock: 1 })];
    const lines = [line({}), line({ slno: 2, itemCode: "FG2", qtyOrdered: 2, rate: 100_000 })];
    const [c] = offerPlan(lines, chainWith(mcs), mcs, new Map(), new Map(), today);
    expect(c.verdict).toBe("Wait: full qty needed");
    expect(c.lines.map((l) => l.short)).toEqual([0, 1]);
  });

  it("skips contracts fully offered and says when nothing is ready", () => {
    const out = offerPlan([line({ qtyOffered: 10 }), line({ contractNo: "S426Y-00002" })], chainWith([]), [], new Map(), new Map(), today);
    expect(out.map((c) => [c.contractNo, c.verdict])).toEqual([["S426Y-00002", "Nothing ready"]]);
  });

  it("lists orders with work left and no ready date", () => {
    const [c] = offerPlan([line({})], chainWith([], ["P726Y-00001"]), [], plant(5), eta(null), today);
    expect(c.lines[0].noReadyDate).toEqual(["P726Y-00001"]);
  });
});
