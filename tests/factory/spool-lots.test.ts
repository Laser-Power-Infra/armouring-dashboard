import { describe, expect, it } from "vitest";
import { parseSpoolLots, prodOrdersIn } from "../../lib/factory/spool-lots.ts";

// A:K plan row, then L blank, then M:X lot block.
const row = (plan: unknown[], lot: unknown[]) => [...plan, ...Array(11 - plan.length).fill(""), "", ...lot];

describe("Spooling lots (Production Planning M:X)", () => {
  it("reads the lot block and skips the header", () => {
    const lots = parseSpoolLots([
      row(["Plan date", "", "", "", "", "", "", "Lot nos", "", "", "Mark complete"], ["Lot No", "Plan date", "Location", "Cable item", "Size", "Spool length", "Spools required", "Spools produced", "Balance", "Status", "Manual complete", "Priority"]),
      row([46360, "KGP", "3.5C 300 XLPE", 24, "4 X 0.8", 1200, 1, "LOT-004"], ["lot-004", 46360, "KGP", "3.5C 300 XLPE", "GI STRIP 4 X 0.8", 1450, 24, 10, 14, "Open", false, 2]),
    ]);
    expect(lots).toEqual([{ lotNo: "LOT-004", machineCode: "ARM5", cableItem: "3.5C 300 XLPE", armourType: "Strip", armourSize: "GI STRIP 4 X 0.8", bobbinsNeeded: 24, bobbinsWound: 10, approved: true, completed: false, priority: 2, prodOrders: [] }]);
  });
  it("closed by status, by the manual tick, or by its plan row", () => {
    const lots = parseSpoolLots([
      row([], ["LOT-1", "", "", "", "GI WIRE 2.5", "", 5, 5, 0, "Complete", "", ""]),
      row([], ["LOT-2", "", "", "", "", "", 5, 2, 3, "Open", true, ""]),
      row([46360, "", "", "", "", "", "", "LOT-3, LOT-9", "", "", true], ["LOT-3", "", "", "", "", "", 5, 1, 4, "Open", false, ""]),
      row([], ["LOT-4", "", "", "", "", "", 5, 1, 4, "Open", false, ""]),
    ]);
    expect(lots.map((l) => [l.lotNo, l.completed])).toEqual([["LOT-1", true], ["LOT-2", true], ["LOT-3", true], ["LOT-4", false]]);
    expect(lots[0].armourType).toBe("Wire");
  });
  it("production orders from the lot's row and from its plan rows", () => {
    expect(prodOrdersIn(["P726Y-00300, p726y 00309", "x P126Y–00666 y", "PL-007", 46360])).toEqual(["P126Y-00666", "P726Y-00300", "P726Y-00309"]);
    const [l] = parseSpoolLots([
      row([46360, "KGP", "P726Y-00300 3.5C 300", "", "", "", "", "LOT-5"], ["LOT-5", "", "", "P726Y-00309", "", "", 4, 0, 4, "Open", "", ""]),
      row([46361, "KGP", "P726Y-00300 again", "", "", "", "", "LOT-5, LOT-6"], []),
    ]);
    expect(l.prodOrders).toEqual(["P726Y-00300", "P726Y-00309"]);
  });
});
