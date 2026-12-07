import { describe, expect, it } from "vitest";
import { judge, latestEdition, limitOf, lotVerdict, pickDrums, scaleFor, standardFor } from "../../lib/factory/sampling.ts";

const T9 = [
  { edition: "1988", lotFrom: 1, lotTo: 50, sample: 2, accept: 0 },
  { edition: "1988", lotFrom: 51, lotTo: 100, sample: 5, accept: 0 },
  { edition: "1988", lotFrom: 101, lotTo: 300, sample: 13, accept: 0 },
  { edition: "1988", lotFrom: 301, lotTo: 500, sample: 20, accept: 1 },
  { edition: "1988", lotFrom: 501, lotTo: null, sample: 32, accept: 2 },
];

describe("IS scale of sampling (Table 9)", () => {
  it("reads n and defectives allowed by lot size", () => {
    expect(scaleFor(T9, 50)).toEqual({ sample: 2, accept: 0 });
    expect(scaleFor(T9, 51)).toEqual({ sample: 5, accept: 0 });
    expect(scaleFor(T9, 300)).toEqual({ sample: 13, accept: 0 });
    expect(scaleFor(T9, 400)).toEqual({ sample: 20, accept: 1 });
    expect(scaleFor(T9, 2000)).toEqual({ sample: 32, accept: 2 });
  });
  it("never more drums than the lot has", () => expect(scaleFor(T9, 1)).toEqual({ sample: 1, accept: 0 }));
  it("standard by insulation, latest edition first", () => {
    expect(standardFor("XLPE")?.standard).toBe("IS 7098-1");
    expect(standardFor("pvc")?.standard).toBe("IS 1554-1");
    expect(standardFor("EPR")).toBeNull();
    expect(latestEdition([{ edition: "1988" }, { edition: "2025" }])).toBe("2025");
  });
});

describe("pickDrums", () => {
  it("n different drums within 1..N, sorted", () => {
    const p = pickDrums(120, 13);
    expect(p).toHaveLength(13);
    expect(new Set(p).size).toBe(13);
    expect(p.every((d) => d >= 1 && d <= 120)).toBe(true);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
  });
  it("all drums when n = N", () => expect(pickDrums(2, 2)).toEqual([1, 2]));
});

describe("judge and lot verdict", () => {
  it("min, max and pass/fail; no limit = not judged", () => {
    expect(judge("min", 12.5, 13, null)).toBe(true);
    expect(judge("min", 12.5, 12.4, null)).toBe(false);
    expect(judge("max", 175, 175, null)).toBe(true);
    expect(judge("ok", null, null, false)).toBe(false);
    expect(judge("min", null, 1, null)).toBeNull();
    expect(limitOf({ id: 4, name: "t", unit: "mm", kind: "min", limit: null, onlyFor: null }, { "4": 0.62 })).toBe(0.62);
  });
  it("accepted when every picked drum is sampled within the allowance; rejected past it", () => {
    const lot = { picked: [3, 9], accept: 0 };
    const all = (pass: boolean) => [3, 9].flatMap((d) => [1, 2].map((c) => ({ drumNo: d, checkId: c, pass })));
    expect(lotVerdict(lot, [1, 2], all(true))).toMatchObject({ sampled: 2, defective: 0, status: "Accepted" });
    expect(lotVerdict(lot, [1, 2], all(true).slice(0, 3))).toMatchObject({ sampled: 1, status: "Sampling" });
    expect(lotVerdict(lot, [1, 2], [{ drumNo: 3, checkId: 1, pass: false }])).toMatchObject({ defective: 1, status: "Rejected" });
    expect(lotVerdict({ picked: [1, 2, 3], accept: 1 }, [1], [{ drumNo: 1, checkId: 1, pass: false }, { drumNo: 2, checkId: 1, pass: true }, { drumNo: 3, checkId: 1, pass: true }])).toMatchObject({ status: "Accepted", defective: 1 });
  });
});
