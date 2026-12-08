import { describe, expect, it } from "vitest";
import { freeStock, offerPlan, offerReadiness, offerRulesFrom, partyOrProject, rupees, type McStock, type PlanLine } from "../../lib/sales/offer-plan.ts";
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

describe("production orders on a line", () => {
  it("shows each recorded production order and why it counts or not", () => {
    const mcs = [mc({ stock: 1 })];
    const [late] = offerPlan([line({})], chainWith(mcs, ["P726Y-00001"]), mcs, plant(5), eta("2026-12-20"), today);
    expect(late.lines[0].prodOrders).toEqual([{ prodOrder: "P726Y-00001", stage: "Sheathing", kmLeft: 5, readyOn: "2026-12-20", counted: false, why: "Ready after the inspection day" }]);
    const [on] = offerPlan([line({})], chainWith(mcs, ["P726Y-00001"]), mcs, plant(5), eta("2026-12-15"), today);
    expect(on.lines[0].prodOrders[0].counted).toBe(true);
    const [none] = offerPlan([line({})], chainWith(mcs, ["P726Y-00009"]), mcs, plant(5), eta(null), today);
    expect(none.lines[0].prodOrders[0].why).toBe("Not in this plant's plan");
  });
});

describe("offer rules are settings", () => {
  it("falls back to the defaults for anything missing or bad", () => {
    expect(offerRulesFrom(null)).toEqual({ callLeadDays: 7, partOfferMinValue: 1e7, mondayToSaturday: true });
    expect(offerRulesFrom({ callLeadDays: 3.5, partOfferMinValue: 5e6 })).toEqual({ callLeadDays: 7, partOfferMinValue: 5e6, mondayToSaturday: true });
  });

  it("uses the saved lead days and part-offer value", () => {
    const mcs = [mc({ stock: 6 })];
    // ₹50 lakh contract: full only by default, part allowed when the limit is ₹40 lakh.
    expect(offerPlan([line({})], chainWith(mcs), mcs, new Map(), new Map(), today)[0].verdict).toBe("Wait: full qty needed");
    expect(offerPlan([line({})], chainWith(mcs), mcs, new Map(), new Map(), today, { callLeadDays: 7, partOfferMinValue: 4e6, mondayToSaturday: true })[0].verdict).toBe("Raise part offer");
    // Ready on 16 Dec: outside a 7-day lead, inside a 10-day one.
    const withProd = (days: number) => offerPlan([line({})], chainWith(mcs, ["P726Y-00001"]), mcs, plant(5), eta("2026-12-16"), today, { callLeadDays: days, partOfferMinValue: 1e7, mondayToSaturday: true })[0].fromProduction;
    expect([withProd(7), withProd(10)]).toEqual([0, 4]);
  });

  it("writes ₹ the way contracts are read", () => {
    expect([rupees(1e7), rupees(5e6), rupees(2.5e7)]).toEqual(["₹1 Cr", "₹50 lakh", "₹2.5 Cr"]);
  });
});

describe("part offer choice per line", () => {
  const mcs = [mc({ stock: 6 })];
  const pick = (c: "yes" | "no") => new Map([["S426Y-00001_1", c] as [string, "yes" | "no"]]);
  it("lets a small contract's line go in part when marked acceptable", () => {
    const [c] = offerPlan([line({})], chainWith(mcs), mcs, new Map(), new Map(), today, undefined, pick("yes"));
    expect([c.verdict, c.offer, c.lines[0].partChoice]).toEqual(["Raise part offer", 6, "yes"]);
  });
  it("holds a big contract's line until full when marked not acceptable", () => {
    const [c] = offerPlan([line({ rate: 2_000_000 })], chainWith(mcs), mcs, new Map(), new Map(), today, undefined, pick("no"));
    expect([c.verdict, c.offer, c.lines[0].offerNow]).toEqual(["Wait: full qty needed", 0, 0]);
  });
  it("still offers a full line marked not acceptable", () => {
    const full = [mc({ stock: 10 })];
    const [c] = offerPlan([line({})], chainWith(full), full, new Map(), new Map(), today, undefined, pick("no"));
    expect([c.verdict, c.offer]).toEqual(["Raise full offer", 10]);
  });
});

describe("PV offer date", () => {
  const full = [mc({ stock: 10 })];
  const timing = (bestDate: string) => () => ({ status: "ok" as const, todayMonth: "2026-11-01", bestMonth: "2026-12-01", bestDate, pvToday: 100, pvBest: 200, provisional: true, note: "" });
  it("holds a contract whose lines are better offered later", () => {
    const [c] = offerPlan([line({})], chainWith(full), full, new Map(), new Map(), today, undefined, undefined, timing("2026-12-31"));
    expect([c.verdict, c.offerOn, c.lines[0].offerOn]).toEqual(["Hold: PV better later", "2026-12-31", "2026-12-31"]);
  });
  it("raises today when today is the favourable date", () => {
    const [c] = offerPlan([line({})], chainWith(full), full, new Map(), new Map(), today, undefined, undefined, timing("2026-12-08"));
    expect([c.verdict, c.offerOn]).toEqual(["Raise full offer", "2026-12-08"]);
  });
});

describe("offered qty that only the MC shows", () => {
  it("drops a line the contract still shows as not offered when its MC was offered in full (S426Y-00221)", () => {
    const mcs = [mc({ qty: 300, qtyOffered: 300, stock: 192.625 })];
    const out = offerPlan([line({ qtyOrdered: 300, qtyOffered: 0 })], chainWith(mcs), mcs, new Map(), new Map(), today);
    expect(out).toEqual([]);
  });
});

describe("proposed offer date for every line", () => {
  const prod = (ready: string, km = 5) => [new Map<string, PlantOrder>([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Sheathing", kmLeft: km }]]), eta(ready)] as const;
  it("a part-allowed line is proposed on the first day anything is ready, a full-only one when all of it is", () => {
    const [pl, et] = prod("2026-12-25", 4);
    const mcs = [mc({ stock: 6 })];
    const [big] = offerPlan([line({ rate: 2_000_000 })], chainWith(mcs, ["P726Y-00001"]), mcs, pl, et, today);
    expect([big.lines[0].offerOn, big.lines[0].qtyOn, big.lines[0].fullDate]).toEqual(["2026-12-08", 6, "2026-12-18"]);
    const [small] = offerPlan([line({})], chainWith(mcs, ["P726Y-00001"]), mcs, pl, et, today);
    expect([small.verdict, small.lines[0].offerOn, small.lines[0].qtyOn, small.offerOn]).toEqual(["Wait: full qty needed", "2026-12-18", 10, "2026-12-18"]);
  });
  it("proposes a date for a line with nothing in stock, from the plan", () => {
    const [pl, et] = prod("2026-12-30", 10);
    const [c] = offerPlan([line({})], chainWith([], ["P726Y-00001"]), [], pl, et, today);
    expect([c.verdict, c.lines[0].firstDate, c.offerOn]).toEqual(["Nothing ready", "2026-12-23", "2026-12-23"]);
  });
  it("has no date when the plan never covers the qty", () => {
    const [c] = offerPlan([line({})], chainWith([]), [], new Map(), new Map(), today);
    expect([c.lines[0].offerOn, c.offerOn]).toEqual([null, null]);
  });
});

describe("offer dates, priority, stock and inspection", () => {
  const prod = (ready: string, km = 10) => [new Map<string, PlantOrder>([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Armouring", kmLeft: km }]]), eta(ready)] as const;
  it("brings a Monday offer to the Saturday before", () => {
    const [pl, et] = prod("2026-12-19");
    const [c] = offerPlan([line({})], chainWith([], ["P726Y-00001"]), [], pl, et, today);
    expect([c.lines[0].offerOn, c.lines[0].dateNote]).toEqual(["2026-12-12", null]);
    const [pl2, et2] = prod("2026-12-21");
    const [d] = offerPlan([line({})], chainWith([], ["P726Y-00001"]), [], pl2, et2, today);
    expect([d.lines[0].offerOn, d.lines[0].qtyOn, d.lines[0].dateNote]).toEqual(["2026-12-12", 10, "Due Monday 2026-12-14: raised the Saturday before"]);
    const ready = [mc({ stock: 10 })];
    const [e] = offerPlan([line({})], chainWith(ready, ["P726Y-00001"]), ready, pl2, et2, new Date("2026-12-07T00:00:00Z"));
    expect(e.lines[0].offerOn).toBe("2026-12-07"); // today is a Monday: the Saturday before is past
  });
  it("puts lines whose armouring has started first", () => {
    const [pl, et] = prod("2026-12-30");
    const out = offerPlan([line({}), line({ contractNo: "S426Y-00002" })], { ...chainWith([], ["P726Y-00001"]), prodOrders: [{ prodOrder: "P726Y-00001", mcNo: "x", contractNo: "S426Y-00002", fgItemCode: "FG1" }] }, [], pl, et, today, undefined, undefined, undefined, { armoured: new Set(["P726Y-00001"]) });
    expect(out.map((c) => [c.contractNo, c.priority])).toEqual([["S426Y-00002", 1], ["S426Y-00001", 2]]);
  });
  it("shows the item's stock on every MC and on the same client's MCs", () => {
    const mcs = [mc({ stock: 2 }), mc({ mcNo: "L126Y-00009", contractNo: "S426Y-00002", stock: 3 }), mc({ mcNo: "L126Y-00010", contractNo: "S426Y-00003", stock: 4 })];
    const lines = [line({}), line({ contractNo: "S426Y-00002" }), line({ contractNo: "S426Y-00003", party: "Other" })];
    const c = offerPlan(lines, chainWith(mcs), mcs, new Map(), new Map(), today).find((x) => x.contractNo === "S426Y-00001")!;
    expect([c.lines[0].fromStock, c.lines[0].clientStock, c.lines[0].itemStock]).toEqual([2, 5, 9]);
  });
  it("takes qty raised in the app off what is left, and a waived inspection needs no call lead", () => {
    const [c] = offerPlan([line({})], chainWith([]), [], new Map(), new Map(), today, undefined, undefined, undefined, { raised: new Map([["S426Y-00001_1", 4]]) });
    expect(c.toOffer).toBe(6);
    const [pl, et] = prod("2026-12-10");
    const [w] = offerPlan([line({})], chainWith([], ["P726Y-00001"]), [], pl, et, today, undefined, undefined, undefined, { waived: new Set(["S426Y-00001_1"]) });
    expect([w.lines[0].inspection, w.lines[0].offerOn, w.verdict]).toEqual(["waived", "2026-12-10", "Nothing ready"]);
  });
});

describe("party or project", () => {
  it("shows the project for the company's own contracts", () => {
    expect(partyOrProject("LASER POWER & INFRA LTD.", "BW25Y-00007 (WBSEDCL - RDSS - NADIA PK-29)")).toBe("Laser project: WBSEDCL - RDSS - NADIA PK-29");
    expect(partyOrProject("LASER POWER & INFRA LTD.", "BW25Y-00007")).toBe("LASER POWER & INFRA LTD.");
    expect(partyOrProject("WBSEDCL", "X (Y)")).toBe("WBSEDCL");
  });
});

describe("expected readiness", () => {
  it("is today from stock, else the ready date of the order that completes the qty", () => {
    const pl = new Map<string, PlantOrder>([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Armouring", kmLeft: 4 }]]);
    const mcs = [mc({ stock: 6 })];
    const [c] = offerPlan([line({ rate: 2_000_000 })], chainWith(mcs, ["P726Y-00001"]), mcs, pl, eta("2026-12-10"), today);
    expect(c.lines[0].readyBy).toBe("2026-12-10");
    const [d] = offerPlan([line({ rate: 2_000_000 })], chainWith(mcs), mcs, new Map(), new Map(), today);
    expect(d.lines[0].readyBy).toBe(null);
  });
});

describe("offers vs readiness", () => {
  const off = (o: Partial<Chain["offers"][number]>) => ({ offerNo: "OF1", slno: 1, offerDate: new Date("2026-12-01T00:00:00Z"), proposeDate: new Date("2026-12-12T00:00:00Z"), mcNo: "L126Y-00001", contractNo: "S426Y-00001", contractSlno: 1, itemCode: "FG1", qtyOffered: 10, qtyInspected: 0, qtyBalance: 10, ...o });
  it("lists inspected offers as done and flags a pending one short by its inspection date", () => {
    const pl = new Map<string, PlantOrder>([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Armouring", kmLeft: 6 }]]);
    const mcs = [mc({ stock: 4 })];
    const chain = { ...chainWith(mcs, ["P726Y-00001"]), offers: [off({}), off({ offerNo: "OF0", qtyInspected: 5, qtyBalance: 0 })] };
    const rows = offerReadiness([line({})], chain, mcs, pl, eta("2026-12-20"), today);
    expect(rows.map((r) => [r.offerNo, r.done, r.ready, r.short, r.readyBy])).toEqual([["OF0", true, true, 0, null], ["OF1", false, false, 6, "2026-12-20"]]);
  });
});
