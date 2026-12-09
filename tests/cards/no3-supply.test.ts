import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import { renderRmj, renderSupplyPlan, rmjList, supplyRows, type SupplyInput } from "../../lib/cards/v5/supply3.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const row = (day: string, machine: string, prodOrder: string, qty: number, materials: PlanRow["materials"]): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder, mc: "SP26Y-00202", partyCable: "", lot: "PL-024", qty, unit: "km", sizeCore: "–",
  material: "–", feed: "", feedStatus: "ok", job: "ACSR", customer: "Nucon", cable: "ACSR Raccoon", jobSpec: "ACSR on FG drums", feeds: [], materials,
});
const data: Card5Data = {
  issue: { id: 1, cardNo: 3, issueDate: "2026-12-08", d0: "2026-12-08", periodEnd: "2026-12-12", s8PulledAt: null, bottleneck: null, review: false, loadedAt: new Date(), halts: [] },
  jobs: [
    row("2026-12-08", "WD17", "P1", 10, [{ material: "Rod", kg: 600 }, { material: "Tape", kg: 5 }]),
    row("2026-12-09", "Skip 8", "P1", 10, [{ material: "Rod", kg: 600 }]),
    row("2026-12-10", "Skip 8", "P2", 5, [{ material: "Rod", kg: 300 }, { material: "Strip", kg: 50 }]),
    row("2026-12-11", "Skip 8", "P2", 0, [{ material: "Rod", kg: 999 }]),
  ],
  notPlanned: [], toConfirm: [], r2: r2FromFile(), workDaysFrom: {}, men: {},
  readAt: { sfg: null, club: null, men: null, bom: null },
};
const input: SupplyInput = {
  from: "snapshot",
  stockAt: "2026-12-08 09:10 IST",
  stock: [{ itemCode: "RA1", item: "Rod", kg: 1000 }, { itemCode: "RS1", item: "Strip", kg: -20 }],
  codes: [{ material: "Rod", itemCode: "RA1" }, { material: "Strip", itemCode: "RS1" }],
  drums: [{ usedOn: "2026-12-09", drumSize: "DR 1600", drumCode: "D16", drumsNeeded: 4, fromStock: 1, toAssemble: 3, prodOrder: "P1", partyCable: "Nucon", note: null }],
};

describe("Card No. 3 – Raw material supply plan and justification", () => {
  const m = buildModel(data);
  it("works out need, stock, short and short-from per material", () => {
    const rows = supplyRows(m, input);
    expect(rows.map((r) => [r.material, r.need, r.stock, r.short, r.shortFrom])).toEqual([
      ["Rod", 1500, 1000, 500, "2026-12-09"], // qty 0 row is not counted
      ["Strip", 50, -20, 50, "2026-12-10"], // negative balance counts as 0
      ["Tape", 5, null, null, null], // not in BOM: stock not known
    ]);
    expect(rows[0].machines).toEqual([["Skip 8", 900], ["WD17", 600]]);
    expect(new Set(rows[0].jobs.map((j) => j.prodOrder))).toEqual(new Set(["P1", "P2"]));
  });
  it("prints the supply plan as summary page then short items page with drums", () => {
    const html = renderSupplyPlan(m, input);
    expect(html.match(/<section class="page port"/g)).toHaveLength(2);
    expect(html).toContain("Raw material supply plan");
    expect(html).toContain("Not printed – source not connected");
    expect(html).toContain("D16");
  });
  it("lists one justification card per material and FG drums last", () => {
    expect(rmjList(m, input).map((x) => x.key)).toEqual(["RMJ_01_Rod_Card_No3", "RMJ_02_Strip_Card_No3", "RMJ_03_Tape_Card_No3", "RMJ_04_FG_drums_Card_No3"]);
    const rod = renderRmj(m, input, "");
    expect(rod).toContain("Rod – requirement");
    expect(rod.match(/<section class="page port"/g)).toHaveLength(2); // few days: machine table on page 1, then item-wise
    expect(rod).toContain("Machine-wise (kg)");
    expect(renderRmj(m, input, "FG drums")).toContain("FG drums – requirement");
    expect(() => renderRmj(m, input, "Nope")).toThrow();
  });
});
