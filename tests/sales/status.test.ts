import { describe, expect, it } from "vitest";
import { chainOf, itemView, parseItemId, itemId, type Chain, type ContractLine } from "../../lib/sales/status.ts";
import { contractLines, prodOrders } from "../../lib/sales/sync.ts";

const D = (s: string) => new Date(`${s}T00:00:00Z`);
const today = D("2026-12-07");
const line: ContractLine = {
  contractNo: "S426Y-00179", slno: 2, party: "ABC", poNo: "PO-1", owner: "ANIRUDDHA BANERJEE", itemCode: "FA1300004", itemName: "3C X 300", um: "KM",
  qtyOrdered: 10, qtyOffered: 0, qtyInspected: 0, qtyDi: 0, qtyBilled: 0, rateType: "FIRM", pvType: null, planSchedule: null, deliveryTerms: null,
};
const empty: Chain = { mcs: [], prodOrders: [], offers: [], requests: [], inspections: [] };
const chain = (c: Partial<Chain>): Chain => ({ ...empty, ...c });
const mc = { mcNo: "L126Y-00322", slno: 2, contractNo: "S426Y-00179", itemCode: "FA1300004", stock: 0 };
const po = { prodOrder: "P726Y-00001", mcNo: "L126Y-00322", contractNo: "S426Y-00179", fgItemCode: "FA1300004" };
const req = (proposeDate: string, qty = 4) => ({ reqId: "r1", mcNo: "L126Y-00322", itemCode: "FA1300004", qty, proposeDate: D(proposeDate), requestedAt: null });

describe("chainOf", () => {
  it("links by contract no. and item, and through the item's MCs", () => {
    const all = chain({
      mcs: [mc, { ...mc, mcNo: "L9", itemCode: "OTHER" }],
      prodOrders: [po, { ...po, prodOrder: "P2", contractNo: "" }, { ...po, prodOrder: "P3", fgItemCode: "OTHER" }],
      requests: [req("2026-12-14"), { ...req("2026-12-14"), reqId: "r2", mcNo: "L9" }],
    });
    const c = chainOf(line, all);
    expect(c.mcs.map((m) => m.mcNo)).toEqual(["L126Y-00322"]);
    expect(c.prodOrders.map((p) => p.prodOrder)).toEqual(["P726Y-00001", "P2"]);
    expect(c.requests.map((r) => r.reqId)).toEqual(["r1"]);
  });
});

describe("itemView", () => {
  const plant = new Map([["P726Y-00001", { prodOrder: "P726Y-00001", stage: "Armouring", kmLeft: 6 }]]);
  const c = chain({ mcs: [mc], prodOrders: [po], requests: [req("2026-12-14")] });

  it("ready by the call when Club & Run expects it before", () => {
    const v = itemView(line, c, plant, new Map([["P726Y-00001", D("2026-12-12")]]), today);
    expect(v).toMatchObject({ status: "Call requested", nextCall: "2026-12-14", ready: "Ready by call", stage: "Armouring", kmLeft: 6 });
  });
  it("late when the expected date is after the call", () => {
    const v = itemView(line, c, plant, new Map([["P726Y-00001", D("2026-12-20")]]), today);
    expect(v.ready).toBe("Late");
    expect(v.readyNote).toMatch(/6 days after the call/);
  });
  it("no ready date when Club & Run has none", () => {
    expect(itemView(line, c, plant, new Map(), today).ready).toBe("No ready date");
  });
  it("stock on its MCs covers the request", () => {
    const v = itemView(line, chain({ ...c, mcs: [{ ...mc, stock: 5 }] }), plant, new Map(), today);
    expect(v.ready).toBe("In stock");
  });
  it("ignores a request more than a week gone", () => {
    const v = itemView(line, chain({ ...c, requests: [req("2026-11-20")] }), plant, new Map(), today);
    expect(v).toMatchObject({ nextCall: null, ready: "No call planned", status: "In production" });
  });
  it("an open offer is the call; inspected-not-DI'd and supplied win over it", () => {
    const offer = { offerNo: "O126Y-616", slno: 2, offerDate: D("2026-09-24"), proposeDate: D("2026-09-24"), mcNo: mc.mcNo, contractNo: line.contractNo, contractSlno: 2, itemCode: line.itemCode, qtyOffered: 0.5, qtyInspected: 0.25, qtyBalance: 0.25 };
    expect(itemView(line, chain({ ...c, offers: [offer] }), plant, new Map(), today)).toMatchObject({ status: "Offered for inspection", ready: "Offered", callFrom: "Offer O126Y-616" });
    const ins = { inspectionNo: "S126D04-2", mcNo: mc.mcNo, itemCode: line.itemCode, qtyDiPending: 1 };
    expect(itemView(line, chain({ ...c, offers: [offer], inspections: [ins] }), plant, new Map(), today).status).toBe("Inspected, DI pending");
    expect(itemView({ ...line, qtyBilled: 10 }, c, plant, new Map(), today).status).toBe("Supplied");
  });
  it("no production order at all", () => {
    expect(itemView(line, empty, plant, new Map(), today).status).toBe("No production order");
  });
});

describe("item id", () => {
  it("round-trips a contract no. with hyphens", () => {
    expect(parseItemId(itemId("S426Y-00179", 2))).toEqual({ contractNo: "S426Y-00179", slno: 2 });
    expect(parseItemId("nope")).toBeNull();
  });
});

describe("sync parsing", () => {
  const at = new Date();
  it("keeps the open-contract row when both ERP views have the line, and blanks the ERP's '0' enquiry", () => {
    const row = { VRNO: "S1", SLNO: "1", ITEM_CODE: "FA1", NET_QTYORDER: "5", ENQUIRY_VRNO: "0", PARTYREFNO: "PO 1", EMP_NAME: "A" };
    const out = contractLines([row], [{ ...row, EMP_NAME: "B" }, { VRNO: null, SLNO: "1", ITEM_CODE: "X" }], at);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ owner: "A", enquiryNo: null, qtyOrdered: 5, qtyBilled: 0 });
  });
  it("one production-order link per order, MC, contract and FG item", () => {
    const r = { PORD_NO: "P1", MC_NO: "L1", CONTRACT_VRNO: null, FGITEMCODE: "FA1" };
    expect(prodOrders([r, r, { ...r, MC_NO: null }], at)).toEqual([{ prodOrder: "P1", mcNo: "L1", contractNo: "", fgItemCode: "FA1", pulledAt: at }]);
  });
});
