import { describe, expect, it } from "vitest";
import { familyColumns, parseDateRules, parseIndex, parsePvLines, sheetDay } from "../../lib/sales/pv-sheet.ts";
import { favourableOffer, offerDays, pvPerUnit } from "../../lib/sales/pv-timing.ts";

const HEAD = ["IEEMA CABLE INDEX DATE (1st of month)", "AL (LME Al ingot)", "CU (wire rod)", "STEEL FLAT 4x0.8", "STEEL WIRE 1.6", "PVC CW-22", "XLPE LV", "XLPE HV", "PE ST7", "ZINC", "TYPE (CIRCULAR / PROVISIONAL)", "PVC HR-11"];
const row = (d: string, al: number, pvc: number, xlpe: number, type = "CIRCULAR") => [d, String(al), "820039", "78250", "76250", String(pvc), String(xlpe), "", "142750", "", type, "1"];
const index = parseIndex([
  HEAD,
  row("1-Dec-2024", 252941, 159825, 147843),
  row("1-Oct-2025", 279597, 156825, 158844),
  row("1-Nov-2026", 341737, 198375, 192471),
  row("12/1/2026", 360000, 198375, 192471, "PROVISIONAL (main metal only)"),
]);
const PROV_HEAD = ["Contract Number", "ITEM CODE", "LOT REVIEWED", "IEEMA/ CACMAI", "BASE PRICE/ PO PRICE WITHOUT FREIGHT/ GST", "PV BASE DATE", "PV OFFER DATE", "AL FACTOR", "PVC FACTOR", "XLPE FACTOR", "AL FACTOR- PRICE ON BASE DATE", "PVC FACTOR- PRICE ON BASE DATE", "XLPE FACTOR- PRICE ON BASE DATE"];
const [line] = parsePvLines([PROV_HEAD, ["RC25Y-00088", "FA0600019", "1st lot", "IEEMA", "", "01-Dec-24", "NOT OFFERED", "0.425", "0.388", "0.078", "252941", "159825", "147843"]]);

describe("PV sheet", () => {
  it("reads both date styles and the provisional month", () => {
    expect([sheetDay("1-Nov-2026"), sheetDay("12/1/2026"), sheetDay("01-Dec-24")]).toEqual(["2026-11-01", "2026-12-01", "2024-12-01"]);
    // As batchGet returns them: serial days (1-Jul-2013 = 41456, 1-Dec-2026 = 46357).
    expect([sheetDay(41456), sheetDay(46357), sheetDay(12)]).toEqual(["2013-07-01", "2026-12-01", null]);
    expect(parseIndex([["DATE", "AL", "TYPE (CIRCULAR / PROVISIONAL)"], [41456, 126775, "CIRCULAR"]])).toEqual([{ month: "2013-07-01", provisional: false, values: { AL: 126775 } }]);
    expect(index.map((m) => [m.month, m.provisional])).toEqual([["2024-12-01", false], ["2025-10-01", false], ["2026-11-01", false], ["2026-12-01", true]]);
  });
  it("finds each factor's index column from its base-date price", () => {
    expect(familyColumns(line, index)).toEqual({ cols: { AL: "AL (LME Al ingot)", PVC: "PVC CW-22", XLPE: "XLPE LV" }, unmapped: [] });
    expect(line.offered).toBe(false);
  });
  it("matches the sheet's PV value for RC25Y-00088 (Oct-25 index: 11,023)", () => {
    expect(pvPerUnit(line, familyColumns(line, index).cols, index[1])).toBe(11022.88);
  });
  it("reads the ERP code rules", () => {
    const rules = parseDateRules([["A) ERP CAL DATE TYPE"], ["PVD", "30", "Back from Insp Offer date(-)", "OFFER", "-", "-30"], ["PV4", "30", "Back From Dispatch", "DISPATCH", "-", "-30"]]);
    expect(rules).toEqual([{ code: "PVD", event: "offer", days: -30 }, { code: "PV4", event: "dispatch", days: -30 }]);
    expect([offerDays("PVD", rules), offerDays("PV4", rules), offerDays("PVX", rules)]).toEqual([-30, null, null]);
  });
});

describe("favourable offer date", () => {
  const today = new Date("2026-12-08T00:00:00Z");
  it("holds the offer till the provisional month when it gives more PV", () => {
    const t = favourableOffer(line, index, -30, today, null);
    expect([t.status, t.todayMonth, t.bestMonth, t.bestDate, t.provisional]).toEqual(["ok", "2026-11-01", "2026-12-01", "2026-12-31", true]);
    expect(t.pvBest!).toBeGreaterThan(t.pvToday!);
  });
  it("offers today when the schedule ends before the better month", () => {
    const t = favourableOffer(line, index, -30, today, new Date("2026-12-20T00:00:00Z"));
    expect([t.bestDate, t.bestMonth]).toEqual(["2026-12-08", "2026-11-01"]);
  });
  it("offers today when the later month is worse", () => {
    const lower = parseIndex([HEAD, row("1-Dec-2024", 252941, 159825, 147843), row("1-Nov-2026", 341737, 198375, 192471), row("12/1/2026", 300000, 198375, 192471, "PROVISIONAL")]);
    expect(favourableOffer(line, lower, -30, today, null).bestDate).toBe("2026-12-08");
  });
  it("says so when a factor has no matching index column", () => {
    const odd = { ...line, basePrices: { ...line.basePrices, AL: 1 } };
    expect(favourableOffer(odd, index, -30, today, null).status).toBe("Factors not mapped");
  });
});
