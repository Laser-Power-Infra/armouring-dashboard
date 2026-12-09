import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { renderGlance } from "../../lib/cards/v5/glance.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import { renderSummary } from "../../lib/cards/v5/summary.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const row = (day: string, machine: string, prodOrder: string, qty: number, extra: Partial<PlanRow> = {}): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder, mc: "SP26Y-00202", partyCable: "", lot: "PL-024", qty, unit: "km", sizeCore: "–",
  material: "–", feed: "", feedStatus: "ok", job: "ACSR", customer: "Nucon", cable: "ACSR Raccoon", jobSpec: "ACSR on FG drums",
  feeds: [{ item: "Aluminium wire", source: "MACHINE", fromMachine: "WD17", firstDay: day, lastDay: day }], ...extra,
});
const r2 = r2FromFile();
const confirm = (seq: number, machine: string, orderRef: string, field = "Rate") => ({ seq, machine, orderRef, field, valueUsed: `v${seq}`, who: "W" });
const data: Card5Data = {
  issue: { id: 1, cardNo: 3, issueDate: "2026-12-03", d0: "2026-12-04", periodEnd: "2026-12-06", s8PulledAt: null, bottleneck: "Skip 8", review: true, loadedAt: new Date(), halts: [] },
  jobs: [row("2026-12-04", "Skip 8", "P726Y-00299", 40), row("2026-12-06", "Skip 8", "P726Y-00300", 8.2), row("2026-12-05", "WD17", "–", 1, { feeds: [{ item: "Rod", source: "RM_STORE" }] })],
  notPlanned: [{ customer: "ABJ", orders: "P726Y-00247", lot: "–", reasonCode: "NOT_IN_LOT", crQty: null, sfgQty: null }],
  toConfirm: [...Array.from({ length: 12 }, (_, i) => confirm(i + 1, "Skip 8", `P726Y-0030${i}`)), confirm(13, "–", "P726Y-00307 · FG drum · 16 mm", "Drum size"), confirm(14, "Skip 8", "P726Y-00299", "BOM")],
  r2, workDaysFrom: {}, men: { "Skip 8": 2, WD17: 1 },
  readAt: { sfg: "03-Dec-26 19:27", club: null, men: null, bom: null },
};
const pagesOf = (html: string) => html.split('<section class="page land">').slice(1);

describe("Card No. 3 layout – Summary", () => {
  const m = buildModel(data);
  const pages = pagesOf(renderSummary(m));
  it("puts two rows of 7 tiles and the actions on page 1, tables on the later pages", () => {
    expect(pages).toHaveLength(3);
    expect(pages[0].match(/class="tile"/g)).toHaveLength(14);
    expect(pages[0]).toContain(`<div class="lab">Machines working</div><div class="val">2</div><div class="sub">of ${r2.machines.length}</div>`);
    expect(pages[0]).toContain('<div class="lab">Slowest step</div><div class="val">Skip 8</div><div class="sub">2 working days</div>');
    expect(pages[0]).toContain(`<div class="val">${3 + r2.sections.length}</div><div class="sub">files</div>`);
    // 13 to confirm (the BOM row is only a note) and the review row; the action names field and value.
    expect(pages[0]).toContain('<div class="lab">To confirm</div><div class="val">13</div>');
    expect(pages[0]).toContain("Confirm · Rate · v1");
    expect(pages[0]).toContain("Production Card No. 3");
    expect(pages[1]).toContain("ACTION REQUIRED – who must act, and by when · Page 1");
  });
  it("lists the parts with each section's machines from R2, and carries the to-confirm table over", () => {
    const sec = r2.sections[0];
    const n = r2.machines.filter((x) => x.section === sec.section).length;
    expect(pages[1]).toContain(`<td><span class="w6">${sec.title.replace("&", "&amp;")}</span></td>`);
    expect(pages[1]).toContain(`<td class="r">${n}</td><td class="r">2</td><td class="r">3</td><td>WD17, Skip 8</td>`);
    expect(pages[1]).toContain("<td>Not in any lot</td>");
    expect(pages[2]).toContain("To confirm – values used on this card (continued)");
    expect(pages[2]).toContain("<td>13</td><td>P726Y-00307</td><td>FG drum · 16 mm</td><td>Drum size</td>");
    expect(pages[2]).toContain("not in ERP BOM");
    expect(pages[2]).toContain("<td>03-Dec-26 19:27</td>");
    expect(pages[2]).toContain('<span class="w6 co">to confirm</span>');
  });
});

describe("Card No. 3 layout – All machines at a glance", () => {
  const m = buildModel(data);
  const pages = pagesOf(renderGlance(m));
  it("lists every machine, 17 a page, with its working days, load and shift", () => {
    expect(pages[0].match(/<tr><td><span class="w6">/g)).toHaveLength(17);
    expect(pages[0]).toContain('<td class="r">2 of 3</td><td class="r">48.2 km</td><td><span class="w6 cr">');
    expect(pages[0]).toContain(r2.sections[0].supervisors);
    expect(pages[0]).not.toContain("Shifts per day");
  });
  it("prints the shift grid of the working machines with total shifts", () => {
    const grid = pages[1].slice(pages[1].indexOf("Shifts per day – for labour planning"));
    expect(grid.match(/<th[ >]/g)).toHaveLength(3);
    // WD17 runs the day shift (R2) on 05 Dec; Skip 8 day and night on 04 and 06 Dec.
    expect(grid).toContain('Total shifts</span></td><td class="c"><span class="w6 cn">1</span></td><td class="c"><span class="w6 cn">4</span></td>');
    expect(grid).toContain('<td><span class="w6">05 Dec</span></td><td class="c" style="background:#fde7d9"><span class="w6 co">D</span></td><td></td>');
    expect(grid).toContain('<td><span class="w6">06 Dec</span></td><td></td><td class="c" style="background:#e6ecf5"><span class="w6 cn">D+N</span></td>');
  });
});
