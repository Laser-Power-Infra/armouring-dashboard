import { describe, expect, it } from "vitest";
import { doneOf, stageOf, withClone, type Clone } from "../../lib/cards/clone";
import type { Tables } from "../../lib/cards/sources";

const row = (o: string, code: string, net: number, extra: Record<string, unknown> = {}) => ({
  PORD_NO: o, MC_NO: "MC1", SFG_BOM: `B-${code}`, SFG_CODE: code, SFG_NAME: code, SFG_NET_ORD_QTY: net, SFG_LEVEL_3_NAME: "CONDUCTOR", SFG_LEVEL_4_NAME: "COMPACT CONDUCTOR",
  FG_LEVEL_4_NAME: "HT POWER CABLE - ARD", FGITEMCODE: "FA1", CONTRACT_VRNO: "SP1", ACC_NAME: "SOME PARTY", FG_ITEM_NAME: "3C X 300", APPROVE_STATUS: "APPROVED", PORD_DATE: "2026-11-01 00:00:00",
  "SFG_REQUIRED_AG_BAL TO PRD FG": 5, ...extra,
});
const lk = (o: string, code: string) => `${o}||MC1||B-${code}||${code}`;
const clone = (over: Partial<Clone> = {}): Clone => ({
  pulledAt: "2026-11-26 12:45 IST", feed: [], inputs: [], ed: { cfg: { KHARAGPUR: true, "POLY PARK": false }, sums: [] }, splits: {}, bom: [], bomData: [], rmStock: [], ...over,
});
const sheet = (over: Partial<Tables> = {}): Tables => ({ lots: [], orders: [], lines: [], drums: [], sfgOrders: [], bom: [], rm: [], men: [], ...over });

describe("stageOf", () => {
  it("maps SFG levels to our stages", () => {
    expect(stageOf("CABLES", "HT POWER CABLE - ARD")).toBe("FINISH");
    expect(stageOf("SEMI FINISHED", "CORE INSULATED HT")).toBe("INSULATION");
    expect(stageOf("SEMI FINISHED", "CORE TAPPED")).toBe("TAPING");
    expect(stageOf("SEMI FINISHED", "LAYING RDS0")).toBe("LAYING");
    expect(stageOf("ARMOURING", "HT POWER ARM")).toBe("ARMOURING");
  });
});

describe("doneOf (SFG getLineProdDone)", () => {
  it("HOD pending 0 = fully done; Done tick = net; else entered qty", () => {
    expect(doneOf(row("P7", "A", 10, { "SFG_REQUIRED_AG_BAL TO PRD FG": 0 }), clone())).toBe(10);
    expect(doneOf(row("P7", "A", 10), clone({ inputs: [{ line_id: lk("P7", "A"), done: "1" }] }))).toBe(10);
    expect(doneOf(row("P7", "A", 10), clone({ inputs: [{ line_id: lk("P7", "A"), prod_done: 3 }] }))).toBe(3);
  });
  it("adds Entry Dashboard qty only for a Kharagpur HOD", () => {
    const ed = { cfg: { KHARAGPUR: true, "POLY PARK": false }, sums: [{ lk: lk("P7", "A"), part: 0, qty: 4 }, { lk: lk("P7", "A"), part: 2, qty: 1 }] };
    expect(doneOf(row("P7", "A", 10), clone({ ed, inputs: [{ line_id: lk("P7", "A"), prod_done: 3, hod: "Kamalesh Sharma" }] }))).toBe(8);
    expect(doneOf(row("P7", "A", 10), clone({ ed, inputs: [{ line_id: lk("P7", "A"), prod_done: 3, hod: "SUPRATIM AICH" }] }))).toBe(3);
  });
  it("split line: parts' done or pd, Entry Dashboard per part (part 0 on part 1)", () => {
    const ed = { cfg: { KHARAGPUR: true }, sums: [{ lk: lk("P7", "A"), part: 0, qty: 1 }, { lk: lk("P7", "A"), part: 2, qty: 2 }] };
    const splits = { [lk("P7", "A")]: [{ qty: 6, done: true, hod: "Kamalesh" }, { qty: 4, pd: 1, done: false, hod: "Kamalesh" }] };
    expect(doneOf(row("P7", "A", 10), clone({ ed, splits }))).toBe(6 + 1 + 1 + 2);
  });
});

describe("withClone", () => {
  const feed = [
    row("P726Y-1", "A", 10), // open
    row("P726Y-2", "A", 10, { "SFG_REQUIRED_AG_BAL TO PRD FG": 0 }), // closed
    row("P126Y-9", "A", 10, { CONTRACT_VRNO: "SP9" }), // P1, in the sheet
    row("P126Y-8", "A", 10), // P1, not in the sheet
  ];
  const old = (prodOrder: string) => ({ prodOrder, fgType: null, stage: "CONDUCTOR", sfgCode: "A", sfgItem: "A", netQty: 10, doneQty: 0, balance: 10, scope: null, sfgBom: "B-A", fgItemCode: "FA1", contractNo: "SP9" });
  const t = withClone(
    sheet({
      lines: [old("P126Y-9"), old("P126Y-7")],
      drums: [{ prodOrder: "P126Y-7", contractNo: "SP9", drumCode: "SHEET", drumSize: "x", drumKm: 1 }],
      bom: [{ sfgBom: "B-A", lineNo: 1, materialCode: "OLD", material: "old", kgPerKm: 1 }],
      rm: [{ itemCode: "R1", item: "old", qtyForPlanning: 5 }, { itemCode: "R2", item: "only sheet", qtyForPlanning: 7 }],
    }),
    clone({
      feed,
      bom: [{ BOM_ID: "B-A", SLNO: 1.001, BOM_ITEM_CODE: "RC1", RM_NAME: "Copper Rod   ", QTYUNIT: 623 }],
      bomData: [{ contract_no: "SP1", item_code: "FA1", drum_code: "MD1", drum_name: "DRUM - 48 X 20 X 28 X 2.25", packing_leanth: "1500" }],
      rmStock: [{ ITEM_CODE: "R1", ITEM_NAME: "Rod", BALANCE_STOCK: 100 }],
    }),
  );
  it("takes open P7 orders and the sheet's other orders, keeps sheet orders the clone lacks", () => {
    expect(t.lines.map((l) => l.prodOrder).sort()).toEqual(["P126Y-7", "P126Y-9", "P726Y-1"]);
    expect(t.lines.find((l) => l.prodOrder === "P726Y-1")).toMatchObject({ scope: "Kharagpur", balance: 10, contractNo: "SP1" });
    expect(t.via).toBe("SFG clone");
  });
  it("BOM, drums and RM from the clone, sheet for what it lacks", () => {
    expect(t.bom).toEqual([{ sfgBom: "B-A", lineNo: 1.001, materialCode: "RC1", material: "Copper Rod", kgPerKm: 623 }]);
    expect(t.drums).toEqual([
      { prodOrder: "P726Y-1", contractNo: "SP1", drumCode: "MD1", drumSize: "48×20×28×2.25", drumKm: 1.5 },
      { prodOrder: "P126Y-7", contractNo: "SP9", drumCode: "SHEET", drumSize: "x", drumKm: 1 },
    ]);
    // RM stock is the clone's alone: a sheet-only item is not added (27-Nov-26).
    expect(t.rm).toEqual([{ itemCode: "R1", item: "Rod", qtyForPlanning: 100 }]);
  });
});
