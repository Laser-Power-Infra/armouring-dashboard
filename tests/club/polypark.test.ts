import { describe, expect, it } from "vitest";
import { failed, lotChecks, profileOf, type LineIn } from "../../lib/club/insight";
import { lotMachine, machineFor, parseArmour, ppExtra } from "../../lib/club/polypark";

const ln = (prodOrder: string, stage: string, sfgItem: string, netQty: number, doneQty: number, fgType: string, sfgBom: string | null = null): LineIn => ({ prodOrder, fgType, stage, sfgItem, netQty, doneQty, balance: netQty - doneQty, sfgBom });
const boms = new Map([["S", "STEEL STRIP 4*0.80 MM (IS)"], ["S2", "STEEL STRIP 4*0.60 MM (N)"], ["W", "STEEL WIRE 1.60 MM (N)"], ["AL", "ALUMINIUM STRIP"]]);
/** An armoured cable of `km`, inner sheath done, nothing armoured. */
const pp = (o: string, km: number, more: { bom?: string; mc?: string; fg?: string; ins?: string; cond?: number; inner?: number; size?: number; count?: number } = {}) => {
  const fg = more.fg ?? "HT POWER CABLE - ARD";
  const p = profileOf(o, [
    ln(o, "CONDUCTOR", `${more.size ?? 300} SQ. MM. COMPACT CONDUCTOR`, 3 * km, more.cond ?? 3 * km, fg),
    ln(o, "INSULATION", `CORE - ${more.ins ?? "XLPE"}`, 3 * km, 3 * km, fg),
    ln(o, "INNER", "INNER", km, more.inner ?? km, fg),
    ln(o, "ARMOURING", "ARMOUR", km, 0, fg, more.bom ?? "S"),
    ln(o, "FINISH", "FG", km, 0, fg),
  ], boms);
  p.pp = ppExtra(more.mc ?? "L126Y-00001", p, more.count ?? null);
  return p;
};
const fails = (o: ReturnType<typeof pp>, lot: ReturnType<typeof pp>[], running = false) => failed(lotChecks(o, lot, running)).map((c) => c.code);

describe("Poly Park armour from the ERP BOM", () => {
  it("reads kind, metal and size; the grade is not part of the size", () => {
    expect(parseArmour("STEEL STRIP 4*0.60 MM (N)   ")).toEqual({ kind: "strip", aluminium: false, size: "4×0.6" });
    expect(parseArmour("STEEL WIRE 1.60 MM (IS)")).toEqual({ kind: "wire", aluminium: false, size: "1.6" });
    expect(parseArmour("ALUMINIUM STRIP")).toEqual({ kind: "strip", aluminium: true, size: null });
    expect(parseArmour("PVC COMPOUND")).toBeNull();
  });
});

describe("Poly Park lot checks (MD rules 12-Dec-26, section B)", () => {
  const a = pp("A", 10);
  it("B1: lots on armour size and machine only – conductor size, kV, insulation, LT / HT, MC series, feed make no difference", () => {
    expect(fails(pp("B", 10, { size: 185 }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { mc: "SP26Y-00009" }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { ins: "PVC" }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { fg: "BIG POWER CABLE - ARD" }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { cond: 0, size: 185 }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { inner: 0 }), [a])).toEqual([]);
  });
  it("B1: keeps strip sizes apart and strip from wire", () => {
    expect(fails(pp("B", 5, { bom: "S2" }), [a])).toEqual(["B1"]);
    expect(fails(pp("B", 5, { bom: "W" }), [a])).toEqual(["B1"]);
  });
  it("B2: strip lot 30 km, wire lot 20 km, with up to 20 % over allowed", () => {
    expect(fails(pp("B", 26), [a])).toEqual([]); // 36 km = 30 + 20 %
    expect(fails(pp("B", 27), [a])).toEqual(["B2"]);
    expect(fails(pp("B", 14, { bom: "W" }), [pp("C", 10, { bom: "W" })])).toEqual([]); // 24 km = 20 + 20 %
    expect(fails(pp("B", 15, { bom: "W" }), [pp("C", 10, { bom: "W" })])).toEqual(["B2"]);
  });
  it("B9: an order over the limit starts a lot alone, marked to split into lots of about the limit (72 km → 24 km)", () => {
    const big = pp("B", 72);
    expect(fails(big, [])).toEqual([]);
    expect(lotChecks(big, [], false).find((c) => c.code === "B2")!.order).toBe("72 km: split into 3 lots of about 24 km");
  });
  it("B1: one armouring machine per lot; shown, not stopped, before the count is filled", () => {
    const no1 = pp("A", 5, { bom: "W", count: 40 });
    expect(fails(pp("B", 5, { bom: "W", count: 30 }), [no1])).toEqual([]);
    expect(fails(pp("B", 5, { bom: "W", count: 60 }), [no1])).toEqual(["B1 machine"]);
    expect(fails(pp("B", 5, { bom: "W" }), [no1])).toEqual([]);
  });
  it("B6: aluminium armour without a size makes no lot until its IS size is worked out", () => {
    expect(fails(pp("B", 5, { bom: "AL" }), [])).toEqual(["B1"]);
    expect(lotChecks(pp("B", 5, { bom: "AL" }), [], false)[0].order).toContain("from the IS standard (B6)");
  });
});

describe("Poly Park armouring machine", () => {
  const strip = parseArmour("STEEL STRIP 4*0.80 MM")!;
  const wire = (mm: string) => parseArmour(`STEEL WIRE ${mm} MM`)!;
  it("runs on No-1 whatever No-1 can make, on No-4 only the rest", () => {
    expect(machineFor(strip, 48)).toBe("Armouring No-1");
    expect(machineFor(strip, 49)).toBe("Armouring No-4");
    expect(machineFor(wire("2.50"), 20)).toBe("Armouring No-1");
    expect(machineFor(wire("3.15"), 20)).toBe("Armouring No-4");
    expect(machineFor(wire("1.60"), 84)).toBe("Armouring No-4");
    expect(machineFor(wire("4.50"), 20)).toBeNull();
    expect(machineFor(strip, 85)).toBeNull();
  });
  it("places aluminium armour by count", () => {
    const al = parseArmour("ALUMINIUM STRIP")!;
    expect([18, 19, 48, 49].map((n) => machineFor(al, n))).toEqual(["Armouring No-6 (or Multistrand 6)", "Armouring No-1", "Armouring No-1", "Armouring No-4"]);
  });
  it("B1: one machine per lot – No-1 items are never clubbed onto No-4", () => {
    expect(lotMachine(["Armouring No-1", "Armouring No-4"])).toBeNull();
    expect(lotMachine(["Armouring No-1", "Armouring No-1"])).toBe("Armouring No-1");
  });
});

describe("Strip-Wire Count lookup", () => {
  it("matches an item regardless of spacing and case", async () => {
    const { countOf } = await import("../../lib/club/polypark");
    const counts = { "3 CORE X 95 SQ. MM. AL/ARM WIRE (XLPE) - 33 KV": 47 };
    expect(countOf(counts, "3 CORE X 95 SQ. MM. AL/ARM  WIRE (XLPE) - 33 KV")).toBe(47);
    expect(countOf(counts, "3 core x 95 sq. mm. al/arm wire (xlpe) - 33 kv")).toBe(47);
    expect(countOf(counts, "3 CORE X 95 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV")).toBeNull();
  });
});
