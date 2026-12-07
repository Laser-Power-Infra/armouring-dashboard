import { describe, expect, it } from "vitest";
import { fifoRate, ledger, stagePerUnit } from "../../lib/factory/fifo.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const layers = [
  { day: d("2026-04-01"), qty: 100, value: 10_000 }, // 100 per kg
  { day: d("2026-05-01"), qty: 100, value: 12_000 }, // 120 per kg
  { day: d("2026-06-01"), qty: 100, value: 15_000 }, // 150 per kg
];

describe("FIFO rate", () => {
  it("uses the oldest stock not yet consumed before the day", () => {
    expect(fifoRate(layers, [], d("2026-06-10"), 50).rate).toBe(100);
    expect(fifoRate(layers, [{ day: d("2026-05-05"), qty: 120 }], d("2026-06-10"), 50).rate).toBe(120);
    // 30 left at 120, then 20 at 150
    expect(fifoRate(layers, [{ day: d("2026-05-05"), qty: 170 }], d("2026-06-10"), 50).rate).toBe(132);
  });
  it("a receipt after the day is not stock yet; consumption on the day itself is not before it", () => {
    expect(fifoRate(layers, [{ day: d("2026-05-10"), qty: 200 }], d("2026-05-10"), 10).rate).toBe(100);
    expect(fifoRate(layers, [{ day: d("2026-05-09"), qty: 200 }], d("2026-05-10"), 10)).toMatchObject({ rate: 120, short: true });
  });
  it("no stock at all: no rate", () => expect(fifoRate([], [], d("2026-06-10"), 5).rate).toBeNull());
});

describe("ledger from the ERP stock tables", () => {
  it("opening, receipts from outside the flow, and outs; godown moves ignored", () => {
    const { layers: l, outs: o } = ledger(
      new Set(["RA1"]),
      [{ ITEM_CODE: "RA1", OPEN_QTY: "10", OPEN_VAL: "1000" }, { ITEM_CODE: "RA1", OPEN_QTY: "-2", OPEN_VAL: "-200" }],
      [
        { ITEM_CODE: "RA1", TXN_DAY: "2026-05-01", TNATURE: "GRNI", RECD: "5", ISSUED: "0", RECD_VAL: "600" },
        { ITEM_CODE: "RA1", TXN_DAY: "2026-05-02", TNATURE: "ISTI", RECD: "5", ISSUED: "5", RECD_VAL: "600" },
        { ITEM_CODE: "RA1", TXN_DAY: "2026-05-03", TNATURE: "PROD", RECD: "0", ISSUED: "4", RECD_VAL: "0" },
      ],
      d("2026-04-01"),
    );
    expect(l.get("RA1")).toEqual([{ day: d("2026-04-01"), qty: 10, value: 1000 }, { day: d("2026-05-01"), qty: 5, value: 600 }]);
    expect(o.get("RA1")).toEqual([{ day: d("2026-05-03"), qty: 4 }]);
  });
});

describe("stage cost per unit", () => {
  it("BOM quantities at FIFO rates; an item with no stock is unpriced", () => {
    const r = stagePerUnit([{ materialCode: "RA1", material: "Al rod", qty: 2 }, { materialCode: "RX", material: "none", qty: 1 }], 10, d("2026-06-10"), new Map([["RA1", layers]]), new Map());
    expect(r.perUnit).toBe(200);
    expect(r.materials.map((m) => m.priced)).toEqual([true, false]);
  });
});
