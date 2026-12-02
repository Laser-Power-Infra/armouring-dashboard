import { describe, expect, it } from "vitest";
import { inputChanges, snapshotData } from "../../lib/cards/snapshot.ts";
import type { Clone } from "../../lib/cards/clone.ts";
import type { Tables } from "../../lib/cards/sources.ts";

describe("source snapshots", () => {
  it("logs a PD/Done edit with its old and new value, and nothing for unchanged or new lines", () => {
    const before = [
      { line_id: "P726Y-00294||SP26Y-00204||B1||MC1", done: "0", prod_done: "11.1", updated_at: "2026-11-28T10:00:00", updated_by: "A" },
      { line_id: "P726Y-00295||SP26Y-00204||B2||MC2", done: "0", prod_done: "5", updated_at: "2026-11-27T10:00:00", updated_by: "A" },
    ];
    const after = [
      { ...before[0], prod_done: "14.2", updated_at: "2026-11-29T09:12:00", updated_by: "JAYANTA" },
      before[1],
      { line_id: "P726Y-00309||L1||B3||MC3", done: "1", prod_done: "0" },
    ];
    expect(inputChanges(before, after)).toEqual([
      { lineId: "P726Y-00294||SP26Y-00204||B1||MC1", updatedAt: "2026-11-29T09:12:00", updatedBy: "JAYANTA", oldDone: "0", newDone: "0", oldPd: "11.1", newPd: "14.2" },
    ]);
  });

  it("keeps SFG's raw records of the planned orders only", () => {
    const tables = { lines: [{ prodOrder: "P726Y-00294" }] } as unknown as Tables;
    const clone = {
      inputs: [{ line_id: "P726Y-00294||a||b||c" }, { line_id: "P726Y-00001||a||b||c" }],
      ed: { cfg: {}, sums: [{ lk: "P726Y-00294||a||b||c", part: 0, qty: 1 }, { lk: "P726Y-00001||a||b||c", part: 0, qty: 2 }] },
      splits: { "P726Y-00294||a||b||c": [], "P726Y-00001||a||b||c": [] },
    } as unknown as Clone;
    const d = snapshotData(tables, clone);
    expect([d.inputs.length, d.ed.length, Object.keys(d.splits)]).toEqual([1, 1, ["P726Y-00294||a||b||c"]]);
  });
});
