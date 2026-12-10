// KGP planner rule update 10-Dec-26 (MD): MS-11 / MS-19, shape and wires, DT-9 – on the Card No. 3 input with the rules on.
import { describe, expect, it } from "vitest";
import { planNo3 } from "../../lib/cards/no3/plan.ts";
import { CARD3_MD, type LtOrder, type No3Input } from "../../lib/cards/no3/input.ts";
import { dt9Ok, ms11Configs, ms11Mode, shapeOf, tapedOf, wiresOf } from "../../lib/cards/no3/ms11.ts";
import input from "./fixtures/no3-input.json";

describe("rules 10-Dec-26", () => {
  it("reads shape and taping from the SFG conductor name", () => {
    expect(shapeOf("50 SQ. MM. SHAPED CONDUCTOR - IS")).toBe("sector");
    expect(shapeOf("300 SQ. MM. COMPACT CONDUCTOR - GENERAL(NCWST) (TPNODL)")).toBe("round");
    expect(tapedOf("300 SQ. MM. COMPACT CONDUCTOR - GENERAL(NCWST) (TPNODL)")).toBe(true);
    expect(shapeOf(undefined)).toBeNull();
  });
  it("steps IS 8130 minimum wires to 7 / 19 / 37 / 61", () => {
    expect([16, 50, 70, 95, 150, 185, 300, 400, 630].map(wiresOf)).toEqual([7, 7, 19, 19, 19, 37, 37, 61, 61]);
  });
  it("picks MS-11 configurations and mode", () => {
    expect(ms11Configs(61, "round", false)).toEqual(["MS-11 full"]);
    expect(ms11Configs(37, "round", false)).toEqual(["MS-11 full", "MS-19"]);
    expect(ms11Configs(37, "round", true)).toEqual(["MS-11 full", "MS-11 split"]);
    expect(ms11Configs(37, "sector", false)).toEqual(["MS-11 full", "MS-11 split"]);
    expect([ms11Mode(14), ms11Mode(14.1)]).toEqual(["MS-11 single", "MS-19 + MS-11 split"]);
  });
  it("checks the DT-9 minimum size", () => {
    expect([dt9Ok(50, 4), dt9Ok(70, 3.5), dt9Ok(16, 5), dt9Ok(10, 5)]).toEqual([false, true, true, false]);
  });

  const lt = (input.lt as unknown as LtOrder[]).map((o) =>
    o.k === "308" ? { ...o, lay: "DT-9" } : o.lay === "Laying 5" && o.k !== "314" ? { ...o, lay: "DT-9", parts: o.parts.map((p) => [...p.slice(0, 7), "300 SQ. MM. SHAPED CONDUCTOR - IS"] as unknown as typeof p) } : o,
  );
  const plan = planNo3({ ...(input as unknown as Omit<No3Input, "md">), lt, md: { ...CARD3_MD, dec10: true, laying5: ["314"] } }, "2026-12-09");
  const on = (m: string) => plan.rows.filter((r) => r.machine === m && r.qty > 0);

  it("lays Laying 5 work on DT-9 at shaped 8 km a day, 314 stays on Laying 5", () => {
    expect(on("Laying 5").every((r) => r.k === "314")).toBe(true);
    const perDay = Map.groupBy(on("DT-9").filter((r) => r.job === "Laying"), (r) => r.d);
    expect(perDay.size).toBeGreaterThan(0);
    for (const rs of perDay.values()) expect(rs.reduce((s, r) => s + r.qty, 0)).toBeLessThanOrEqual(8 + 1e-9);
  });
  it("lays 308 (PVC outer core) on DT-9, 316 on Skip 1602", () => {
    expect(on("DT-9").some((r) => r.k === "308" && r.job === "AB cable laying")).toBe(true);
    expect(on("Skip 1602").every((r) => r.k === "316")).toBe(true);
  });
  it("labels conductor jobs from IS wires and gives the MS-11 table", () => {
    expect(on("MS-14").filter((r) => r.core.startsWith("300 ")).every((r) => r.job.startsWith("Conductor · 37-wire"))).toBe(true);
    expect(on("MS-14").every((r) => /^Conductor · (19|37)-wire · /.test(r.job))).toBe(true);
    expect(plan.ms11?.mode).toBe("MS-11 single");
    expect(plan.ms11?.jobs.length).toBeGreaterThan(0);
  });
});
