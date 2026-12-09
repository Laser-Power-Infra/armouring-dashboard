// One-to-one test (PLANNER_LOGIC.md section 0): on the Card No. 3 input (data.py, SFG 08-Dec-26 19:50) with day 0 =
// 09-Dec-26, the port gives exactly plan.py's lines (fixtures written by plan.py itself).
import { describe, expect, it } from "vitest";
import { planNo3, psum } from "../../lib/cards/no3/plan.ts";
import { CARD3_MD, type No3Input } from "../../lib/cards/no3/input.ts";
import input from "./fixtures/no3-input.json";
import golden from "./fixtures/no3-golden.json";

const plan = planNo3({ ...(input as unknown as Omit<No3Input, "md">), md: CARD3_MD }, "2026-12-09");
const round = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;

describe("Card No. 3 planner", () => {
  it("sums like Python", () => {
    expect(psum([0.1, 0.2, 0.3])).toBe(0.6);
    expect(psum([1e16, 1, -1e16])).toBe(1);
  });
  it("gives plan.py's 604 lines, last day 02 Feb", () => {
    expect(plan.rows.length).toBe(604);
    expect(plan.last).toBe(golden.last);
    expect(plan.left).toEqual(golden.left);
    expect(plan.lotBreaks).toEqual(golden.lotBreaks);
  });
  it("matches every line", () => {
    const got = plan.rows.map((r) => ({ d: r.d, machine: r.machine, k: r.k, job: r.job, core: r.core, qty: round(r.qty, 6), unit: r.unit, feed: r.feed, extra: r.extra, mat: r.mat }));
    for (let i = 0; i < golden.rows.length; i++) {
      const { mat, ...rest } = got[i];
      const { mat: want, ...wantRest } = golden.rows[i] as (typeof golden.rows)[number] & { mat: Record<string, number> };
      expect(rest, `line ${i}`).toEqual(wantRest);
      expect(Object.keys(mat), `line ${i} materials`).toEqual(Object.keys(want));
      for (const [m, kg] of Object.entries(want)) expect(Math.abs(mat[m] - kg), `line ${i} ${m}`).toBeLessThan(1e-3);
    }
  });
  it("matches the extruder capacity check", () => {
    for (const [m, x] of Object.entries(golden.xchk)) expect({ ...plan.xchk[m], kg: round(plan.xchk[m].kg, 3) }).toEqual({ ...x, kg: round(x.kg, 3) });
  });
});

describe("Card No. 3 card lines (render.py)", () => {
  it("gives 597 job lines, 19 of 22 machines working, last day 02 Feb", async () => {
    const { cardJobs, cardRows } = await import("../../lib/cards/no3/rows.ts");
    const inp = input as unknown as Pick<No3Input, "lt">;
    expect(cardJobs(plan, inp).filter((r) => r.k !== "halt").length).toBe(597);
    const rows = cardRows(plan, inp, "2026-12-09", (m) => m);
    expect(new Set(rows.filter((r) => r.feedStatus !== "halt").map((r) => r.machine)).size).toBe(19);
    expect(rows.at(-1)!.day).toBe("2027-02-02");
    expect(rows.some((r) => r.machine === "Extruder 35")).toBe(false);
  });
});
