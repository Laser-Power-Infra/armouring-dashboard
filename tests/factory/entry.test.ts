import { describe, expect, it } from "vitest";
import { checkCoil, checkReceipt, type ReceiptForm } from "../../lib/factory/entry.ts";
import { codeIn, pickItem } from "../../lib/factory/items.ts";
import { parsePhotoPath } from "../../lib/factory/photos.ts";

const items = [
  { code: "MA0100001", name: "ALUMINIUM ROD 9.5 MM EC GRADE", unit: "KG" },
  { code: "MA0100002", name: "ALUMINIUM ROD 9.5 MM ALLOY", unit: "KG" },
  { code: "MS0300004", name: "GI STRIP 4 X 0.8 MM", unit: "KG" },
];

describe("pickItem", () => {
  it("a printed code in the master wins", () => expect(pickItem("anything", "MS0300004", items)).toEqual({ code: "MS0300004", by: "code" }));
  it("a code inside the text counts too", () => expect(codeIn("GI strip (ms0300004) 4x0.8")).toBe("MS0300004"));
  it("the only item with every word", () => expect(pickItem("GI strip 4 x 0.8 mm", null, items)).toEqual({ code: "MS0300004", by: "name" }));
  it("never the best of several", () => expect(pickItem("Aluminium rod 9.5", null, items)).toBeNull());
  it("a code not in the master is not trusted", () => expect(pickItem("rod", "ZZ9999999", items)).toBeNull());
});

const receipt = (r: Partial<ReceiptForm> = {}): ReceiptForm => ({ source: "bought", party: "ABC Polymers", docNo: "INV-12", docDate: "2026-12-07", note: null, photoIds: [1, 1, 2], lines: [{ itemText: "PVC compound", itemCode: null, qty: 2, unit: "MT", weightKg: 2000, lotNo: "B7", drumCode: null }], ...r });

describe("checkReceipt", () => {
  it("accepts a good receipt and drops repeated photo ids", () => {
    const c = checkReceipt(receipt(), false);
    expect(c.ok && c.value.photoIds).toEqual([1, 2]);
  });
  it("external needs intercompany or bought; in-house is always in-house", () => {
    expect(checkReceipt(receipt({ source: "" }), false)).toMatchObject({ ok: false });
    expect(checkReceipt(receipt({ source: "" }), true)).toMatchObject({ ok: true, value: { source: "inhouse" } });
  });
  it("needs a party, a document no. and a described line", () => {
    expect(checkReceipt(receipt({ party: " " }), false)).toMatchObject({ ok: false });
    expect(checkReceipt(receipt({ docNo: "" }), false)).toMatchObject({ ok: false });
    expect(checkReceipt(receipt({ lines: [{ itemText: "", itemCode: null, qty: 5, unit: null, weightKg: null, lotNo: null, drumCode: null }] }), false)).toMatchObject({ ok: false, error: "Line 1: type what the material is." });
    expect(checkReceipt(receipt({ lines: [] }), false)).toMatchObject({ ok: false });
  });
  it("rejects a bad date and negative weights", () => {
    expect(checkReceipt(receipt({ docDate: "07/12/2026" }), false)).toMatchObject({ ok: false });
    expect(checkReceipt(receipt({ lines: [{ itemText: "x", itemCode: null, qty: null, unit: null, weightKg: -1, lotNo: null, drumCode: null }] }), false)).toMatchObject({ ok: false });
  });
});

describe("checkCoil", () => {
  it("needs a coil no. and unique bobbin numbers", () => {
    expect(checkCoil({ coilNo: "", heatNo: null, weightKg: null, itemText: null, photoIds: [], bobbins: [] })).toMatchObject({ ok: false });
    expect(checkCoil({ coilNo: "C1", heatNo: null, weightKg: 900, itemText: null, photoIds: [], bobbins: [{ bobbinNo: "b12", weightKg: 300 }, { bobbinNo: "B12", weightKg: 300 }] })).toMatchObject({ ok: false });
    expect(checkCoil({ coilNo: "C1", heatNo: null, weightKg: 900, itemText: null, photoIds: [], bobbins: [{ bobbinNo: "B12", weightKg: 300 }, { bobbinNo: "", weightKg: null }] })).toMatchObject({ ok: true });
  });
});

describe("parsePhotoPath", () => {
  it("only factory/<plant>/<point>/<file>", () => {
    expect(parsePhotoPath("factory/kgp/steel_bobbin/tag-x1Y.jpg")).toEqual({ plant: "kgp", point: "steel_bobbin" });
    expect(parsePhotoPath("factory/xyz/steel_bobbin/a.jpg")).toBeNull();
    expect(parsePhotoPath("factory/kgp/other/a.jpg")).toBeNull();
    expect(parsePhotoPath("factory/kgp/steel_bobbin/../a.jpg")).toBeNull();
  });
});
