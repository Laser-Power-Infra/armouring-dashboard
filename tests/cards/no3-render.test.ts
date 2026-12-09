// The Card No. 3 parts drawn from the Card No. 3 planner (plan.py port) on its input of 08-Dec-26 19:50, day 0 =
// 09-Dec-26: cover checks on the Summary, day 0 and SFG time on every page, shifts per day from the row labels,
// machine-card actions per label, the inspection "Planned today" text per section, and the FG drums as drum_asm.py.
import { describe, expect, it } from "vitest";
import { planDrums, type DrumGrids, type OrderDrum } from "../../lib/cards/build-drums.ts";
import { no3Checks, type No3Checks } from "../../lib/cards/no3/checks.ts";
import { CARD3_MD, type No3Input } from "../../lib/cards/no3/input.ts";
import { planNo3 } from "../../lib/cards/no3/plan.ts";
import { cardRows, WD_FEEDS } from "../../lib/cards/no3/rows.ts";
import { addDays } from "../../lib/cards/calendar.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { renderGlance } from "../../lib/cards/v5/glance.ts";
import { buildModel, shiftCode } from "../../lib/cards/v5/model.ts";
import { machineCards, plannedToday, renderInspection, renderMachineCard, renderSectionHead } from "../../lib/cards/v5/no2.ts";
import { renderRaw } from "../../lib/cards/v5/raw.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import { renderSummary } from "../../lib/cards/v5/summary.ts";
import input from "./fixtures/no3-input.json";

const D0 = "2026-12-09";
const inp = input as unknown as Omit<No3Input, "md">;
const plan = planNo3({ ...inp, md: CARD3_MD }, D0);
const r2 = r2FromFile();
const grp = new Map(r2.machines.map((m) => [m.machine, m.grp]));
// The build keeps the Sioplas 4 halt in issue.halts, not as a card row.
const jobs: PlanRow[] = cardRows(plan, inp, D0, (m) => grp.get(m) ?? m).filter((r) => r.feedStatus !== "halt");
const checks = no3Checks(plan, D0, "08-Dec-26 19:50", (d) => addDays(D0, d));
const periodEnd = jobs.at(-1)!.day;

const data = (over: { checks?: No3Checks | null; s8PulledAt?: string | null; jobs?: PlanRow[] } = {}): Card5Data => ({
  issue: {
    id: 1, cardNo: 3, issueDate: "2026-12-08", d0: D0, periodEnd, s8PulledAt: over.s8PulledAt ?? null, bottleneck: null, review: true, loadedAt: new Date(),
    halts: [{ machine: "Sioplas 4", day: "2026-12-20", note: "Changeover halt", detail: "33 / 11 kV change (1-day halt, MD)" }],
    checks: over.checks === undefined ? checks : over.checks,
  },
  jobs: over.jobs ?? jobs, notPlanned: [], toConfirm: [], r2,
  workDaysFrom: Object.fromEntries(WD_FEEDS), men: {}, readAt: { sfg: null, club: "08-Dec-26 19:50", men: null, bom: null },
});
const m = buildModel(data());
const pagesOf = (html: string) => html.split('<section class="page ').slice(1);

describe("Part 1 Summary – Card No. 3 cover checks", () => {
  const html = renderSummary(m);
  it("prints the lot run order check, OK with no breaks", () => {
    expect(checks.lotBreaks).toEqual([]);
    expect(html).toContain("Club &amp; Run lot run order check");
    expect(html).toContain("Breaks: 0 · Laying · Armouring · Inner · Outer · OK");
    expect(html).not.toContain("card not issued");
  });
  it("marks every lot break ERROR and the card not issued", () => {
    const broken = { ...checks, lotBreaks: [{ machine: "Laying 5", stage: "Laying", day: "12 Dec", order: "P726Y-00311", after: "P726Y-00294 (lot 25)" }] };
    const out = renderSummary(buildModel(data({ checks: broken })));
    expect(out).toContain("LOT ORDER BREAK – card not issued");
    expect(out).toContain('<td>Laying 5</td><td>Laying</td><td>12 Dec</td><td>P726Y-00311</td><td>P726Y-00294 (lot 25)</td><td><span class="w6 cr">ERROR</span></td>');
  });
  it("prints the extruder capacity check per extruder as planned, Extruder 35 and 51 named", () => {
    expect(html).toContain("Extruder capacity check · planned compound against MD t / day");
    // Extruder 22: 36 days, 1.20 t/day, 0 full, 8 feed, 27 stock limit, 1 other → ERROR.
    expect(html).toContain('<td>Extruder 22</td><td>XLPE 3.5 t · PVC 5.5 t</td><td class="r">36</td><td class="r">1.20</td><td class="r">0</td><td class="r">8</td><td class="r">27</td><td class="r">1</td><td><span class="w6 cr">ERROR</span></td>');
    expect(html).toContain("<td>Extruder 35</td><td>XLPE 2.5 t · PVC 3.5 t</td>");
    expect(html).toContain("<td>Extruder 51</td>");
  });
  it("lists the proposed rules and sends them and the card to the MD", () => {
    expect(html).toContain("Proposed rules – not MD rules · awaiting MD OK");
    expect(html.match(/<td><span class="w6">Proposed<\/span><\/td>/g)).toHaveLength(checks.proposed.length);
    expect(html).toContain('<td><span class="w6">Proposed rules</span></td><td>OK / change · 10 rules</td><td><span class="w6 cr">MD</span></td>');
    expect(html).toContain('<td><span class="w6">Production Card No. 3</span></td><td>Review · approve for issue</td><td><span class="w6 cr">MD</span></td>');
  });
  it("shows none of it on an issue built before the checks", () => {
    const old = renderSummary(buildModel(data({ checks: null })));
    expect(old).not.toContain("lot run order check");
    expect(old).not.toContain("Extruder capacity check");
    expect(old).not.toContain("Proposed rules");
  });
});

describe("Day 0 and SFG data time on every page", () => {
  const stamp = "Day 0 09-Dec-26 · SFG data as of 08-Dec-26 19:50";
  it("prints both in the running head of every part", () => {
    for (const html of [renderSummary(m), renderGlance(m), renderRaw(m), renderSectionHead(m, 4), renderMachineCard(m, 8, "Armouring 5"), renderInspection(m, 7)]) {
      const pages = pagesOf(html);
      expect(pages.length).toBeGreaterThan(0);
      for (const p of pages) expect(p).toContain(stamp);
    }
  });
  it("falls back to the SFG pull of an issue with no checks", () => {
    const old = buildModel(data({ checks: null, s8PulledAt: "2026-12-08 19:50 IST" }));
    for (const p of pagesOf(renderSummary(old))) expect(p).toContain(stamp);
  });
});

describe("Part 2 All machines – shifts and load as render.py", () => {
  it("reads the shift of a day from the row labels", () => {
    const r = (labels: string[], qty = 1) => ({ qty, feedStatus: "ok" as const, labels });
    expect(shiftCode("Skip 1602", [r([])])).toBe("D");
    expect(shiftCode("Buncher 4", [r(["Day shift only"])])).toBe("D");
    expect(shiftCode("MS-11", [r(["Day shift only"]), r(["2 shifts"])])).toBe("D+N");
    expect(shiftCode("Extruder 22", [r(["Compound change"])])).toBe("D+N");
    expect(shiftCode("Extruder 22", [r([], 0)])).toBe("");
    expect(shiftCode("WD14", [r(["Day shift only"], 0)], true)).toBe("D");
  });
  it("gives WD14 the day shift only, a 24-hour machine D+N, and Armouring 5 the slowest step", () => {
    const by = new Map(m.machines.map((x) => [x.name, x]));
    expect(new Set(by.get("WD14")!.shiftByDay!.values())).toEqual(new Set(["D"]));
    expect(new Set(by.get("Extruder 52")!.shiftByDay!.values())).toEqual(new Set(["D+N"]));
    expect(by.get("Armouring 5")).toMatchObject({ load: "BOTTLENECK", loadLabel: "Slowest step" });
    expect(by.get("MS-18")).toMatchObject({ load: "NO_WORK", loadLabel: "No work" });
    const html = renderGlance(m);
    expect(html).toContain('<td><span class="w6">WD14</span></td>');
    expect(html).toContain(">Day shift only</span>");
  });
  it("starts the shift grid on the first working day and keeps an old issue on its R2 shifts", () => {
    const later = jobs.filter((j) => j.day >= "2026-12-11");
    const html = renderGlance(buildModel(data({ jobs: later })));
    const grid = html.slice(html.indexOf("Shifts per day"));
    expect(grid).not.toContain(">09 Dec<");
    expect(grid).toContain(">11 Dec<");
    expect(buildModel(data({ checks: null })).machines.every((x) => x.shiftByDay === null)).toBe(true);
  });
});

describe("Parts 4–8 machine cards", () => {
  it("has no card for WD14, WD17 or Boiler 7", () => {
    const names = [4, 5, 6, 7, 8].flatMap((no) => machineCards(m, no).map((x) => x.name));
    expect(names).not.toContain("WD14");
    expect(names).not.toContain("WD17");
    expect(names).not.toContain("Boiler 7");
    // Card No. 3's 16 machine cards (Skip 1602 added in the R2 rules v5.6).
    expect(names).toEqual(["Skip (12+7)-1", "Skip (12+7)-2", "Skip 8", "Skip 10", "Skip 11", "Buncher 4", "MS-14", "MS-11", "Extruder 22", "Extruder 51", "Extruder 52", "Sioplas 4", "Laying 5", "Laying 7", "Skip 1602", "Armouring 5"]);
  });
  it("adds one action per row label, for the shift supervisor on the same date", () => {
    const strip = jobs.find((j) => j.machine === "Armouring 5" && j.labels?.includes("Strip change"))!;
    const html = renderMachineCard(m, 8, "Armouring 5");
    const day = `${strip.day.slice(8)} ${["Dec", "Jan", "Feb"][["12", "01", "02"].indexOf(strip.day.slice(5, 7))]}`;
    expect(html).toContain(`<td><span class="w6">Armouring 5 · ${strip.prodOrder}</span></td><td>Strip change</td><td><span class="w6 cr">Shift supervisor</span></td><td><span class="w6">${day}</span></td>`);
    const fg = jobs.find((j) => j.machine === "Skip 8" && j.labels?.[0]?.startsWith("FG drums"))!;
    const skip8 = renderMachineCard(m, 4, "Skip 8");
    expect(skip8).toContain(`<td>${fg.labels![0].split(" · assemble")[0].replace("&", "&amp;")}</td><td><span class="w6 cr">Shift supervisor</span></td>`);
    expect(skip8).not.toContain("assemble day before");
  });
  it("prints no label action on an issue built before the labels", () => {
    const old = buildModel(data({ checks: null, jobs: jobs.map((j) => ({ ...j, labels: [] })) }));
    expect(renderMachineCard(old, 8, "Armouring 5")).not.toContain("<td>Strip change</td>");
  });
});

describe("Parts 4–8 inspection cards – Planned today", () => {
  /** A planned row of the machine and job, with the core ("*" = as planned), qty and unit given. */
  const row = (machine: string, job: string, sizeCore: string, qty: number, unit: string) => {
    const j = jobs.find((x) => x.machine === machine && x.job === job)!;
    return { ...j, sizeCore: sizeCore === "*" ? j.sizeCore : sizeCore, qty, unit };
  };
  it("prints each section's fields as the issued cards", () => {
    const c = row("MS-14", "Conductor · 19-wire", "95 sq mm – FULL core", 3, "core km");
    expect(plannedToday(4, c)).toBe(`${c.prodOrder} · ${c.customer} · 95 sq mm – FULL core`);
    const i = row("Extruder 22", "Insulation · XLPE", "300 sq mm – FULL core", 3, "core km");
    expect(plannedToday(5, i)).toBe(`${i.prodOrder} · ${i.customer} · Insulation · XLPE · 300 sq mm – FULL core`);
    const o = row("Extruder 52", "Outer sheath", "–", 4.53, "km");
    expect(plannedToday(5, o)).toBe(`${o.prodOrder} · ${o.customer} · Outer sheath`);
    const s = row("Sioplas 4", "HT insulation 11 kV", "*", 2.4, "core km");
    expect(plannedToday(6, s)).toBe(`${s.prodOrder} · ${s.customer} · HT insulation 11 kV · 2.4 core km`);
    const l = row("Laying 5", "Laying", "*", 0.94, "km");
    expect(plannedToday(7, l)).toBe(`${l.prodOrder} · ${l.customer} · 0.9 km`);
    const a = row("Armouring 5", "Armouring · Strip 4×0.60", "*", 2.1, "km");
    expect(plannedToday(8, a)).toBe(`${a.prodOrder} · ${a.customer} · Armouring · Strip 4×0.60 · 2.1 km`);
  });
  it("uses it on the inspection pages", () => {
    const first = jobs.find((j) => j.machine === "Laying 5")!;
    expect(renderInspection(m, 7)).toContain(`${first.prodOrder} · ${first.customer} · ${first.qty.toFixed(1)} km`);
  });
});

describe("FG drums as drum_asm.py", () => {
  const grids: DrumGrids = { stock: [["Drum code", "Drum size (as per contract)", "Current stock (fill)", "Flange stock KHARAGPUR (nos)", "Flange stock POLY PARK (nos)"]] };
  const order = (machine: string, job: string) => jobs.find((j) => j.machine === machine && j.job === job)!.prodOrder;
  const drum = (prodOrder: string, drumKm: number): OrderDrum => ({ prodOrder, drumCode: `X-${prodOrder}`, drumSize: "60×30×32×3", drumKm });

  it("counts outer sheath and AB cable laying, ready 4 days before, over the whole card period", () => {
    const sheath = order("Extruder 52", "Outer sheath");
    const ab = order("Skip 1602", "AB cable laying");
    const { need } = planDrums(jobs, grids, D0, [drum(sheath, 0.5), drum(ab, 0.5)]);
    const of = (po: string) => need.filter((r) => r.prodOrder === po);
    const metres = (po: string, job: string) => jobs.filter((j) => j.prodOrder === po && j.job === job).reduce((n, j) => n + j.qty, 0);
    expect(of(sheath).reduce((n, r) => n + r.drumsNeeded, 0)).toBe(Math.ceil(Math.round(metres(sheath, "Outer sheath") / 0.5 * 1e6) / 1e6));
    expect(of(ab).reduce((n, r) => n + r.drumsNeeded, 0)).toBe(Math.ceil(Math.round(metres(ab, "AB cable laying") / 0.5 * 1e6) / 1e6));
    for (const r of [...of(sheath), ...of(ab)]) expect(r.readyBy).toBe(addDays(r.usedOn, -4));
    expect(of(ab)[0].note).toBe("AB cable laying: Skip 1602");
    // Drums due after the first 15 days are kept on a Card No. 3 plan.
    expect(need.some((r) => r.readyBy >= addDays(D0, 15))).toBe(true);
  });

  it("rounds up every day: 0.3 km then 0.3 km on 0.5 km drums is 1 drum, then 1 more", () => {
    const base = jobs.find((j) => j.job === "Outer sheath")!;
    const rows = [base, { ...base, day: addDays(base.day, 1) }].map((j) => ({ ...j, qty: 0.3 }));
    const { need } = planDrums(rows, grids, D0, [drum(base.prodOrder, 0.5)]);
    expect(need.map((r) => [r.usedOn, r.drumsNeeded])).toEqual([[base.day, 1], [addDays(base.day, 1), 1]]);
  });
});
