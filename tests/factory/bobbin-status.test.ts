import { describe, expect, it } from "vitest";
import { parseBobbinStatus, parseOwned } from "../../lib/factory/bobbin-status.ts";

describe("Bobbin Status sheet", () => {
  it("reads A:E, skips undated rows and the header, adds up repeats", () => {
    const rows = parseBobbinStatus([
      ["Sl", "Bobbin status", "Item", "No. of bobbins", "Date"],
      [1, "Loaded", "GI STRIP 4 X 0.8", 12, 46363],
      [2, "Filled", "GI STRIP 4 X 0.8", 8, "07/12/2026"],
      [3, "Filled", "GI STRIP 4 X 0.8", 2, 46363],
      [4, "Empty", "", 30, ""],
    ]);
    expect(rows.map((r) => [r.state, r.count, r.date.toISOString().slice(0, 10)])).toEqual([["Loaded", 12, "2026-12-07"], ["Filled", 10, "2026-12-07"]]);
  });
  it("reads the count check G:J and owned K:L", () => {
    const { checks, owned } = parseOwned([
      [46363, 118, 120, -2, 46300, 120],
      [46362, 120, 120, 0, "", ""],
      ["", "", "", "", 46000, 110],
    ]);
    expect(checks).toEqual([
      { date: new Date("2026-12-07T00:00:00Z"), totalCounted: 118, owned: 120, difference: -2 },
      { date: new Date("2026-12-06T00:00:00Z"), totalCounted: 120, owned: 120, difference: 0 },
    ]);
    expect(owned.map((o) => [o.fromDate.toISOString().slice(0, 10), o.owned])).toEqual([["2026-10-05", 120], ["2025-12-09", 110]]);
  });
});
