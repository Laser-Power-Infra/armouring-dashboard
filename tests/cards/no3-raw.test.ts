import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { renderRaw } from "../../lib/cards/v5/raw.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const row = (day: string, machine: string, qty: number, materials: PlanRow["materials"]): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder: "P726Y-00299", mc: "SP26Y-00202", partyCable: "", lot: "PL-024", qty, unit: "km", sizeCore: "–",
  material: "–", feed: "", feedStatus: "ok", job: "ACSR", customer: "Nucon", cable: "ACSR Raccoon", jobSpec: "ACSR on FG drums", feeds: [], materials,
});
const mat = (i: number, k: number) => ({ material: `M${String(i).padStart(2, "0")}`, kg: k });
const data: Card5Data = {
  issue: { id: 1, cardNo: 3, issueDate: "2026-12-08", d0: "2026-12-08", periodEnd: "2026-12-10", s8PulledAt: null, bottleneck: null, review: false, loadedAt: new Date(), halts: [] },
  jobs: [
    row("2026-12-08", "Skip 8", 40, Array.from({ length: 16 }, (_, i) => mat(i, 1500 - i))),
    row("2026-12-10", "MS-14", 8, [mat(0, 1000.4)]),
    row("2026-12-09", "Skip 8", 0, [mat(0, 99)]),
  ],
  notPlanned: [], toConfirm: [], r2: r2FromFile(), workDaysFrom: {}, men: {},
  readAt: { sfg: null, club: null, men: null, bom: null },
};

describe("Card No. 3 layout (Part 3, Raw material)", () => {
  const m = buildModel(data);
  const html = renderRaw(m);
  const pages = html.split('<section class="page ').slice(1);
  it("prints the grid 15 materials a part, every day of the period, then the machine page and the daily issue", () => {
    expect(pages).toHaveLength(4);
    expect(pages[0]).toContain("Raw material issue plan (kg) – 1 of 2");
    expect(pages[0].match(/<th class="r">/g)).toHaveLength(15);
    expect(pages[0]).toContain("Issued ✓");
    expect(pages[0]).toContain("09 Dec"); // a day with no issue still has its row
    expect(pages[1].match(/<th class="r">/g)).toHaveLength(1);
    expect(pages[2]).toContain("Which machine takes each material (kg)");
    expect(pages[3].startsWith("port")).toBe(true);
    expect(pages[3]).toContain("Daily issue plan – machine-wise · 08 Dec – 10 Dec");
  });
  it("sums a material over machines and days, largest first, and leaves out rows with no qty", () => {
    expect(pages[0]).toContain(`${m.label("page:Raw material")}`);
    expect(pages[0].indexOf(">M00<")).toBeLessThan(pages[0].indexOf(">M01<"));
    expect(pages[0]).toContain(">2,500<"); // 1,500 + 1,000.4; the 99 kg of the qty-0 row is not counted
    expect(pages[2]).toContain("Skip 8 1,500 · MS-14 1,000");
    expect(html).not.toContain(">99<");
  });
  it("points later pages back to the page with the actions", () => {
    const long = renderRaw(buildModel({ ...data, issue: { ...data.issue, periodEnd: "2026-12-25" } })).split('<section class="page ').slice(1);
    expect(long[0]).not.toContain("· Page 1<");
    expect(long[1]).toContain("by when · Page 1<");
    expect(long[3]).toContain("by when · Page 3<");
  });
  it("lists the daily issue by date and machine, today outlined, no Poly Park lorry rows", () => {
    expect(pages[3]).toContain('<tr class="ol olt"');
    expect(pages[3]).toContain("08 Dec · TODAY");
    expect(pages[3]).toContain("<td>MS-14</td><td>M00</td>");
    expect(pages[3]).not.toMatch(/lorry|Poly Park/i);
    expect(pages[3].match(/<td colspan="4">/g)).toHaveLength(2);
  });
});
