import { describe, expect, it } from "vitest";
import { failed, lotChecks, profileOf, type LineIn } from "../../lib/club/insight";
import { lotMachine, machineFor, parseArmour, ppExtra } from "../../lib/club/polypark";

const ln = (prodOrder: string, stage: string, sfgItem: string, netQty: number, doneQty: number, fgType: string, sfgBom: string | null = null): LineIn => ({ prodOrder, fgType, stage, sfgItem, netQty, doneQty, balance: netQty - doneQty, sfgBom });
const boms = new Map([["S", "STEEL STRIP 4*0.80 MM (IS)"], ["S2", "STEEL STRIP 4*0.60 MM (N)"], ["W", "STEEL WIRE 1.60 MM (N)"], ["AL", "ALUMINIUM STRIP"]]);
/** An armoured cable of `km`, inner sheath done, nothing armoured. */
const pp = (o: string, km: number, more: { bom?: string; mc?: string; fg?: string; ins?: string; cond?: number; inner?: number; size?: number } = {}) => {
  const fg = more.fg ?? "HT POWER CABLE - ARD";
  const p = profileOf(o, [
    ln(o, "CONDUCTOR", `${more.size ?? 300} SQ. MM. COMPACT CONDUCTOR`, 3 * km, more.cond ?? 3 * km, fg),
    ln(o, "INSULATION", `CORE - ${more.ins ?? "XLPE"}`, 3 * km, 3 * km, fg),
    ln(o, "INNER", "INNER", km, more.inner ?? km, fg),
    ln(o, "ARMOURING", "ARMOUR", km, 0, fg, more.bom ?? "S"),
    ln(o, "FINISH", "FG", km, 0, fg),
  ], boms);
  p.pp = ppExtra(more.mc ?? "L126Y-00001", p);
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

describe("Poly Park lot checks", () => {
  const a = pp("A", 10);
  it("passes the same armour size whatever the conductor size (PCR-D-02)", () => expect(fails(pp("B", 10, { size: 185 }), [a])).toEqual([]));
  it("keeps strip sizes apart and strip from wire (PCR-D-01)", () => {
    expect(fails(pp("B", 5, { bom: "S2" }), [a])).toEqual(["PCR-D-01"]);
    expect(fails(pp("B", 5, { bom: "W" }), [a])).toEqual(["PCR-D-01"]);
  });
  it("never mixes L and SP series, small and big cable, or two insulations", () => {
    expect(fails(pp("B", 5, { mc: "SP26Y-00009" }), [a])).toEqual(["PCR-D-03"]);
    expect(fails(pp("B", 5, { fg: "SMALL POWER CABLE - ARD" }), [pp("C", 5, { fg: "BIG POWER CABLE - ARD" })])).toEqual(["PCR-D-04"]);
    expect(fails(pp("B", 5, { ins: "PVC" }), [a])).toEqual(["PCR-D-05"]);
  });
  it("clubs LT with HT on the same armour size, inside the HT limit (PCR-F-02, F-03)", () => {
    expect(fails(pp("B", 5, { fg: "BIG POWER CABLE - ARD" }), [a])).toEqual([]);
    expect(fails(pp("B", 21, { fg: "BIG POWER CABLE - ARD" }), [a])).toEqual(["PCR-E-04"]);
  });
  it("limits a strip lot to 30 km and a wire lot to 20 km of armouring left", () => {
    expect(fails(pp("B", 20), [a])).toEqual([]);
    expect(fails(pp("B", 21), [a])).toEqual(["PCR-E-04"]);
    expect(fails(pp("B", 11, { bom: "W" }), [pp("C", 10, { bom: "W" })])).toEqual(["PCR-E-03"]);
  });
  it("lets an order over the limit start a lot alone, marked to split (PCR-E-05)", () => {
    const big = pp("B", 72);
    expect(fails(big, [])).toEqual([]);
    expect(lotChecks(big, [], false).find((c) => c.code === "PCR-E-04")!.order).toBe("72 km: split into 3 lots of about 24 km");
  });
  it("holds back an order whose conductor has not started, unless a running lot makes that size (PCR-D-06)", () => {
    const fresh = pp("B", 5, { cond: 0 });
    expect(fails(fresh, [a])).toEqual(["PCR-D-06"]);
    expect(fails(fresh, [a], true)).toEqual([]);
    expect(fails(pp("B", 5, { cond: 0, size: 185 }), [a], true)).toEqual(["PCR-D-06"]);
  });
  it("gives a feed-missing order a different lot (PCR-J-01)", () => expect(fails(pp("B", 5, { inner: 0 }), [a])).toEqual(["PCR-J-01"]));
  it("makes no lot yet for aluminium armour or an armour size the BOM does not give", () => expect(fails(pp("B", 5, { bom: "AL" }), [])).toEqual(["PCR-D-01", "PCR-G-03"]));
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
    expect([18, 19, 48, 49].map((n) => machineFor(al, n))).toEqual(["Armouring 6 (or Multistrand 6)", "Armouring No-1", "Armouring No-1", "Armouring No-4"]);
  });
  it("never splits a lot by machine: one item on No-4 takes the lot there", () => {
    expect(lotMachine(["Armouring No-1", "Armouring No-4"])).toBe("Armouring No-4");
    expect(lotMachine(["Armouring No-1", "Armouring No-1"])).toBe("Armouring No-1");
  });
});
