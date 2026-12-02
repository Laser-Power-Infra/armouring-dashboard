import { describe, expect, it } from "vitest";
import { classifyGodown, machineKey, seriesOf } from "../../lib/dhulagori/plant.ts";
import { capacity, normalOf, windowStart } from "../../lib/dhulagori/capacity.ts";
import { compareDays } from "../../lib/dhulagori/compare.ts";

describe("classifyGodown", () => {
  it("reads a Dhulagori machine from its WIP godown", () => {
    expect(classifyGodown("G0195", "EXTRUDER NO-23 WIP - P0032")).toMatchObject({ kind: "machine", name: "EXTRUDER NO-23", series: "EXTRUDER", plant: "P0032" });
    expect(classifyGodown("G0315", "QUADDING NO-1 WIP- P006")).toMatchObject({ kind: "machine", plant: "P0006", series: "QUADDING" });
    expect(classifyGodown("G0365", "SKIP MACHINE (12+7) - 4 WIP P0022")).toMatchObject({ kind: "machine", series: "SKIP MACHINE (12+7)" });
  });
  it("never takes Kharagpur", () => {
    expect(classifyGodown("G0201", "EXTRUDER NO-22 KGP WIP - P0061").kind).toBe("kgp");
    expect(classifyGodown("G0340", "ARMOURING NO- 5 WIP - P0049").kind).toBe("kgp");
    expect(classifyGodown("G0185", "SCRAP KGP SHED 1").kind).toBe("kgp");
  });
  it("leaves unclear godowns out with a reason", () => {
    expect(classifyGodown("G0214", "ARMOURING NO-1 WIP - P0005")).toMatchObject({ kind: "unclear", reason: /Armouring 1/ });
    expect(classifyGodown("G0002", "WIP GODOWN").kind).toBe("unclear");
    expect(classifyGodown("G0245", "EXTRUDER NO-6 WIP - P0004 (CLOSED)").kind).toBe("unclear");
    expect(classifyGodown("G0003", "FINISH GOODS GODOWN").kind).toBe("unclear");
  });
  it("matches Grid and ERP spellings", () => {
    expect(machineKey("EXTRUDER No-23")).toBe(machineKey("EXTRUDER NO-23"));
    expect(seriesOf("ANNEALER-NO-1")).toBe("ANNEALER");
  });
});

describe("capacity", () => {
  it("averages working days, takes the median and best day, and lists long gaps", () => {
    const rows = [
      { day: "2026-06-02", qty: 10 },
      { day: "2026-06-02", qty: 2 }, // two items the same day
      { day: "2026-06-03", qty: 6 },
      { day: "2026-06-04", qty: 0 }, // no output: not a working day
      { day: "2026-06-20", qty: 9 },
      { day: "2026-07-01", qty: 99 }, // outside the window
    ];
    const c = capacity(rows, "2026-06-01", "2026-06-25");
    expect(c.workingDays).toBe(3);
    expect(c.average).toBe(9);
    expect(c.median).toBe(9);
    expect(c.best).toEqual({ day: "2026-06-02", qty: 12 });
    expect(c.shutdowns).toEqual([{ from: "2026-06-04", to: "2026-06-19", days: 16 }]);
    expect(c.enough).toBe(false);
  });
  it("says not enough data with no rows", () => {
    expect(capacity([], "2026-06-01", "2026-06-30")).toMatchObject({ workingDays: 0, average: null, median: null, enough: false });
  });
  it("takes 6 calendar months back", () => {
    expect(windowStart("2026-12-01")).toBe("2026-06-02");
  });
  it("takes the MD's rule inputs: window length, minimum working days, basis of normal", () => {
    expect(windowStart("2026-12-01", 3)).toBe("2026-09-02");
    const rows = [
      { day: "2026-06-02", qty: 4 },
      { day: "2026-06-03", qty: 6 },
      { day: "2026-06-04", qty: 11 },
    ];
    expect(capacity(rows, "2026-06-01", "2026-06-05").enough).toBe(false);
    const c = capacity(rows, "2026-06-01", "2026-06-05", 3);
    expect(c.enough).toBe(true);
    expect([normalOf(c, "average"), normalOf(c, "median"), normalOf(c, "best")]).toEqual([7, 6, 11]);
  });
});

describe("compareDays", () => {
  it("marks gaps over 2% and one-sided days", () => {
    const r = compareDays(new Map([["2026-11-02", 10], ["2026-11-03", 10], ["2026-11-04", 5]]), new Map([["2026-11-02", 10.1], ["2026-11-03", 11], ["2026-11-05", 1]]), "2026-11-01", "2026-11-30");
    expect(r.map((x) => x.differs)).toEqual([false, true, true, true]);
  });
});

describe("Grid", () => {
  it("is never read for Kharagpur", async () => {
    const { readGrid } = await import("../../lib/dhulagori/source.ts");
    expect(() => readGrid("kgp")).toThrow(/never read for Kharagpur/);
  });
});
