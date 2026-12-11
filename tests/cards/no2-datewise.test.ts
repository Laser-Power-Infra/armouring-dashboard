// MD card format 11-Dec-26: armour size column after Armouring 5; a unit's Total only with 2+ machine columns of that unit.
import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { renderSectionHead } from "../../lib/cards/v5/no2.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const row = (day: string, machine: string, prodOrder: string, qty: number, jobSpec: string, cable: string, unit = "km"): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder, mc: "MC", partyCable: "", lot: "PL-001", qty, unit, sizeCore: "–",
  material: "–", feed: "", feedStatus: "ok", job: jobSpec, customer: "X", cable, jobSpec, feeds: [{ item: "Inner-sheathed", source: "STOCK" }],
});
const data = (jobs: PlanRow[]): Card5Data => ({
  issue: { id: 1, cardNo: 9, issueDate: "2026-12-11", d0: "2026-12-11", periodEnd: "2026-12-12", s8PulledAt: null, bottleneck: null, review: false, loadedAt: new Date(), halts: [] },
  jobs, notPlanned: [], toConfirm: [], r2: r2FromFile(), workDaysFrom: {}, men: { "Armouring 5": 4, "Extruder 52": 4, "Extruder 22": 4 },
  readAt: { sfg: null, club: null, men: null, bom: null },
});

describe("date-wise planned qty (MD 11-Dec-26)", () => {
  it("adds the armour size · order · cable · km column after Armouring 5, one line per size, and no lone Total", () => {
    const html = renderSectionHead(
      buildModel(
        data([
          row("2026-12-11", "Armouring 5", "P726Y-00295", 4, "Armouring · Strip 4×0.80", "3.5C×95 Al XLPE"),
          row("2026-12-11", "Armouring 5", "P726Y-00294", 2, "Armouring · Strip 4×0.80", "3.5C×95 Al XLPE"),
          row("2026-12-12", "Armouring 5", "P726Y-00260", 9.95, "Armouring · Wire 1.40", "4C×16 Al PVC"),
        ]),
      ),
      8,
    );
    expect(html).toContain("Armour size · order · cable · km");
    expect(html).toContain("Strip 4×0.80 · 295, 294 · 3.5C×95 Al XLPE · 6.00");
    expect(html).toContain("Wire 1.40 · 260 · 4C×16 Al PVC · 9.95");
    expect(html).not.toContain("Total<br>km");
  });

  it("keeps the Total column for a unit two machine columns share", () => {
    const html = renderSectionHead(
      buildModel(
        data([
          row("2026-12-11", "Extruder 22", "P726Y-00295", 10, "Insulation · XLPE", "c", "core km"),
          row("2026-12-11", "Extruder 52", "P726Y-00295", 4, "Inner sheath", "c"),
          row("2026-12-11", "Extruder 51", "P726Y-00308", 6, "Insulation · XLPE", "c", "core km"),
        ]),
      ),
      5,
    );
    expect(html).toContain("Total<br>core km");
    expect(html).not.toContain("Total<br>km");
  });
});
