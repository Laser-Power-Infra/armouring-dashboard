// A5 (MD rules 12-Dec-26): lots from the Club & Run working sheet, read by cell value; approval in column K.
import { describe, expect, it } from "vitest";
import { parseLotSheet } from "../../lib/dhulagori/lot-sheet.ts";

const lotRow = (lot: string, k: unknown) => [lot, "steel strip 4×0.8", "Armouring No-1", 28, "", "", "", "", "", "", k];

describe("A5: Club & Run working sheet", () => {
  it("lots in PL order; approved only when the MD ticked column K", () => {
    const r = parseLotSheet([["Lot", "Armour"], lotRow("PL-02", false), lotRow("PL-01", true), lotRow("PL-03", "TRUE"), ["Total", "", 99]], [], "P126Y");
    expect(r.lots).toEqual([
      { lotNo: "PL-01", runOrder: 1, approvedByMd: true },
      { lotNo: "PL-02", runOrder: 2, approvedByMd: false },
      { lotNo: "PL-03", runOrder: 3, approvedByMd: true },
    ]);
  });
  it("orders by row order within their lot; rows without a series order, or an order twice, are listed and not taken", () => {
    const r = parseLotSheet(
      [lotRow("PL-01", true), lotRow("PL-02", false)],
      [["Lot", "Prod order"], ["PL-01", "P126Y-00012"], ["PL-02", "p126y-00007"], ["PL-01", "P126Y-00003"], ["PL-01", "L426Y-00001"], ["PL-02", "P126Y-00012"], ["PL-09", "P126Y-00050"]],
      "P126Y",
    );
    expect(r.orders).toEqual([
      { prodOrder: "P126Y-00012", lotNo: "PL-01", runOrderInLot: 1 },
      { prodOrder: "P126Y-00007", lotNo: "PL-02", runOrderInLot: 1 },
      { prodOrder: "P126Y-00003", lotNo: "PL-01", runOrderInLot: 2 },
      { prodOrder: "P126Y-00050", lotNo: "PL-09", runOrderInLot: 1 },
    ]);
    expect(r.skipped).toEqual(["Row 5: PL-01 without a P126Y production order", "Row 6: P126Y-00012 is in a lot already", 'Row 7: PL-09 is not on the "Lots (Armour-wise)" tab']);
  });
});

describe("A5: a large order split over lots (B9)", () => {
  it("plans the order with its first lot and lists the other parts", () => {
    const r = parseLotSheet([lotRow("PL-07", false), lotRow("PL-08", false)], [["PL-07", "P126Y-01037 (part 1)"], ["PL-08", "P126Y-01037 (part 2)"]], "P126Y");
    expect(r.orders).toEqual([{ prodOrder: "P126Y-01037", lotNo: "PL-07", runOrderInLot: 1 }]);
    expect(r.skipped).toEqual(["P126Y-01037 (part 2) in PL-08: planned with its first lot"]);
  });
});
