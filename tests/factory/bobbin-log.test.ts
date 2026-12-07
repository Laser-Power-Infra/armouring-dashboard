import { describe, expect, it } from "vitest";
import { parseBobbinLog } from "../../lib/factory/bobbin-log.ts";

describe("Bobbin Log sheet", () => {
  it("reads the documented columns A–N", () => {
    const [r] = parseBobbinLog([[46363, "A", "GI-7", "Ramesh", 0.5833333, "b12", "LOT-004", "GI STRIP 4 X 0.8", 112, 1450, "", "", 312.5, "A1"]]);
    expect(r).toEqual({ date: new Date("2026-12-07T00:00:00Z"), shift: "A", bobbinNo: "B12", offTime: "14:00", spoolingMachine: "GI-7", operator: "Ramesh", lotNo: "LOT-004", item: "GI STRIP 4 X 0.8", turns: 112, lengthM: 1450, weightKg: 312.5 });
  });
  it("free lot and not applicable are no lot; item from L when H is blank", () => {
    const rows = parseBobbinLog([
      ["07/12/2026", "B", "", "", "2:05 PM", "B13", "FREE LOT", "", "", "", "", "GI WIRE 2.5", "", ""],
      ["2026-12-07", "C", "", "", "23:10", "B14", "Not applicable", "", "", "", "", "", "", ""],
    ]);
    expect(rows.map((r) => [r.lotNo, r.offTime, r.item, r.date.toISOString().slice(0, 10)])).toEqual([[null, "14:05", "GI WIRE 2.5", "2026-12-07"], [null, "23:10", null, "2026-12-07"]]);
  });
  it("skips rows with no date or no bobbin, and keeps the last of a repeated row", () => {
    const rows = parseBobbinLog([["", "A", "", "", "10:00", "B1"], [46363, "A", "", "", "10:00", ""], [46363, "A", "", "", "10:00", "B1", "LOT-1"], [46363, "A", "", "", "10:00", "b1", "LOT-2"]]);
    expect(rows).toHaveLength(1);
    expect(rows[0].lotNo).toBe("LOT-2");
  });
});
