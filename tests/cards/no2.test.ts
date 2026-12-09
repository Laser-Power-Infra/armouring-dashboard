import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { inspectionPages, machineCards, no2File, renderInspection, renderMachineCard, renderSectionHead } from "../../lib/cards/v5/no2.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const row = (day: string, machine: string, prodOrder: string, qty: number, extra: Partial<PlanRow> = {}): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder, mc: "SP26Y-00202", partyCable: "", lot: "PL-024", qty, unit: "km", sizeCore: "–",
  material: "–", feed: "", feedStatus: "ok", job: "ACSR", customer: "Nucon", cable: "ACSR Raccoon", jobSpec: "ACSR on FG drums",
  feeds: [{ item: "Aluminium wire", source: "MACHINE", fromMachine: "WD17", firstDay: day, lastDay: day }], ...extra,
});
const data: Card5Data = {
  issue: { id: 1, cardNo: 2, issueDate: "2026-11-28", d0: "2026-11-28", periodEnd: "2026-11-30", s8PulledAt: null, bottleneck: null, review: false, loadedAt: new Date(), halts: [] },
  jobs: [row("2026-11-28", "Skip 8", "P726Y-00299", 40, { drumNote: "FG drums 16" }), row("2026-11-30", "Skip 8", "P726Y-00300", 8.2)],
  notPlanned: [], toConfirm: [], r2: r2FromFile(), workDaysFrom: { WD17: ["Skip 8"] }, men: { "Skip 8": 2 },
  readAt: { sfg: null, club: null, men: null, bom: null },
};

describe("Card No. 3 layout (Parts 4–8)", () => {
  const m = buildModel(data);
  it("gives a machine card only to machines with a job line, one page per card day", () => {
    expect(machineCards(m, 4).map((x) => x.name)).toEqual(["Skip 8"]);
    const html = renderMachineCard(m, 4, "Skip 8");
    expect(html.match(/<section class="page port">/g)).toHaveLength(3);
    expect(html).toContain("29 Nov · No work");
    expect(html).toContain("FG drums 16");
    expect(no2File(m, 4, "machine", "Skip 8")).toBe("1_Machine_Card_Skip_8_Card_No2");
  });
  it("makes an inspection page per working day per machine with a checklist, WD machines listing what they feed", () => {
    const pages = inspectionPages(m, 4);
    expect(pages.map((p) => `${p.date} ${p.machine} ${p.variant}`)).toEqual(["28 Nov WD17 Wire drawing", "28 Nov Skip 8 Conductor", "30 Nov WD17 Wire drawing", "30 Nov Skip 8 Conductor"]);
    expect(pages[0]).toMatchObject({ planLabel: "Feeds", planText: "Skip 8", reviewBy: "29 Nov · 10:00" });
    expect(renderInspection(m, 4)).toContain("Stage 12 – diameter (mm)");
  });
  it("takes the responsible person (R2 for:<section>) and supervisors from R2 on the process-head card", () => {
    const html = renderSectionHead(m, 4);
    expect(html).toContain("For: Responsible: Mukesh Sharma | Section In-charge: Debika Pan | Supervisor: Abhijit Mallick");
    expect(html).toContain("FOR ACTION – Mukesh Sharma · shift supervisors");
    expect(html).toContain("Date-wise planned qty");
    expect(html).toContain("40.00");
    expect(html).toContain('<section class="page land"');
  });
});
