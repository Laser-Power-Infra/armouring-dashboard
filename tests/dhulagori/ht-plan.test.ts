// Poly Park HT cable rules of the MD, 11-Dec-26: machine choice, rule rates, to-confirm points and the plan.
import { describe, expect, it } from "vitest";
import { armouringRoute, conductorClasses, htRoutes, tapingOf, type HtItem, type HtStage } from "../../lib/dhulagori/ht-rules.ts";
import { planHt, type HtInput, type HtLine, type HtOrderIn } from "../../lib/dhulagori/ht-plan.ts";
import { parseArmour } from "../../lib/club/polypark.ts";

const ALL = new Set<HtStage>(["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"]);
const item = (cable: string, more: Partial<HtItem> = {}): HtItem => {
  const kv = /(\d+)\s*KV/i.exec(cable);
  const sq = /(\d+)\s*SQ/i.exec(cable);
  const co = /(\d+)\s*CORE/i.exec(cable);
  return {
    cable, kv: kv ? Number(kv[1]) : null, sqmm: sq ? Number(sq[1]) : null, cores: co ? Number(co[1]) : null,
    bom: { TAPING: ["Copper Tape - 50 X 0.060 MM"], LAYING: ["PVC FILLER"], INSULATION: [], CONDUCTOR: ["Aluminium Wire Rod"] },
    armour: parseArmour("STEEL STRIP 4*0.80 MM (IS)"), armourMaterial: "STEEL STRIP 4*0.80 MM (IS)", count: 30, ...more,
  };
};
const routeOf = (it: HtItem, stage: HtStage) => htRoutes(it, ALL).find((r) => r.stage === stage)!;
const ms = (it: HtItem, stage: HtStage) => routeOf(it, stage).choices.map((c) => `${c.machine} ${c.rate ?? "?"}`);

describe("D: conductor (IS 8130 wires, machine order, rates)", () => {
  it("D1: smallest of 7 / 19 / 37 / 61 at or above the IS minimum", () => {
    expect([35, 50, 95, 150, 185, 300, 400, 630].map((s) => conductorClasses(s, false).wires)).toEqual([7, 7, 19, 19, 37, 37, 61, 61]);
  });
  it("61 strands: MST-1 only, its rate is the MD's open point J4", () => {
    const r = routeOf(item("3 CORE X 400 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV"), "CONDUCTOR");
    expect(r.choices.map((c) => c.machine)).toEqual(["MST-1"]);
    expect(r.hold?.code).toBe("J4");
  });
  it("300 sq mm: MST-2 first, MST-1 after it (D2-5 over D2-2); MST-1 has two rates – to confirm", () => {
    expect(ms(item("3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "CONDUCTOR")).toEqual(["MST-2 15", "MST-1 ?"]);
  });
  it("37 strands: MST-2, MST-7, MST-1, MST-6", () => {
    expect(routeOf(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "CONDUCTOR").choices.map((c) => c.machine)).toEqual(["MST-2", "MST-7", "MST-1", "MST-6"]);
  });
  it("19 strands: Skip (12+7)-3 / -4 at 65; with taping over the conductor MST-2 / MST-7 at 10 (D5, MD 12-Dec-26)", () => {
    expect(ms(item("3 CORE X 120 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "CONDUCTOR")).toEqual(["Skip (12+7)-3 65", "Skip (12+7)-4 65"]);
    const taped = item("3 CORE X 120 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV", { bom: { CONDUCTOR: ["Aluminium Wire Rod", "NON CONDUCTIVE WATER SWELLABLE TAPE 25 * 0.3 MM"] } });
    expect(ms(taped, "CONDUCTOR")).toEqual(["MST-2 10", "MST-7 10"]);
    expect(routeOf(taped, "CONDUCTOR").hold).toBeNull();
    // the common HT rate stays for the others: 37-strand 240 sq mm on MST-2 at 15
    expect(ms(item("3 CORE X 240 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "CONDUCTOR")[0]).toBe("MST-2 15");
  });
  it("7 strands cable conductor up to 50 sq mm: Skip 2, 6, 7, 1", () => {
    expect(ms(item("3 CORE X 35 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "CONDUCTOR")).toEqual(["Skip 2 70", "Skip 6 70", "Skip 7 65", "Skip 1 65"]);
  });
});

describe("E: HT insulation", () => {
  it("lines and rates by kV and size", () => {
    expect(ms(item("3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV"), "INSULATION")).toEqual(["CCV Line 6", "Sioplas 4 (KGP) 6"]);
    expect(ms(item("3 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV"), "INSULATION")).toEqual(["Sioplas 4 (KGP) 6"]);
    expect(ms(item("3 CORE X 400 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "INSULATION")).toEqual(["Sioplas 4 (KGP) 10", "CCV Line 8"]);
    expect(ms(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "INSULATION")).toEqual(["Sioplass-01 15", "Sioplas 3 (KGP) 12"]);
    expect(ms(item("3 CORE X 240 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "INSULATION")).toEqual(["Sioplass-01 12", "Sioplas 3 (KGP) 12"]);
  });
  it("J8: a BOM compound other than the rule's line is shown, not decided", () => {
    const it8 = item("3 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV", { bom: { INSULATION: ["Semi Con - CCV", "XLPE Compound CCV (FINAL)"] } });
    expect(routeOf(it8, "INSULATION").hold?.code).toBe("J8");
  });
});

describe("F: HT taping", () => {
  it("F2: variety from the taping BOM", () => {
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM"])).toBe("COPPER");
    expect(tapingOf(["copper tape - 50 x 0.06 mm", "SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.3 MM"])).toBe("COPPER_WS");
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM", "SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("COPPER_SC");
    expect(tapingOf(["Polyster Tape 50 MM * 0.05", "SEMI CONDUCTIVE WATER SWELLABLE TAPE", "copper tape"])).toBe("DOUBLE");
    expect(tapingOf(["SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("SC_ONLY");
  });
  it("11 kV copper on No-1, 2, 3; 33 kV never on No-3", () => {
    expect(ms(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "TAPING")).toEqual(["Taping No-1 12", "Taping No-2 12", "Taping No-3 12"]);
    expect(ms(item("3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV"), "TAPING")).toEqual(["Taping No-1 12", "Taping No-2 12"]);
  });
  it("33 kV with water swellable tape: 12 (33 kV core) or 6 (COPPER_WS) – to confirm, never picked", () => {
    const r = routeOf(item("3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV", { bom: { TAPING: ["copper tape", "SEMI CONDUCTIVE WATER SWELLABLE TAPE"] } }), "TAPING");
    expect(r.hold?.code).toBe("Q1");
  });
  it("DOUBLE is two processes, each at 6 on No-1 / No-2", () => {
    const rs = htRoutes(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV", { bom: { TAPING: ["Polyster Tape", "WATER SWELLABLE TAPE", "copper tape"] } }), ALL);
    expect(rs.filter((r) => r.stage.startsWith("TAPING")).map((r) => [r.stage, r.choices.map((c) => `${c.machine} ${c.rate}`)])).toEqual([
      ["TAPING", ["Taping No-1 6", "Taping No-2 6"]],
      ["TAPING_2", ["Taping No-1 6", "Taping No-2 6"]],
    ]);
  });
});

describe("G, H: laying and sheathing", () => {
  it("G2 / G3: DT-3 then DT-4; PP filler DT-4 only at its size rate; 33 kV ≤ 185 PP filler = J2", () => {
    expect(ms(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "LAYING")).toEqual(["DT-3 8", "DT-4 7"]);
    expect(ms(item("3 CORE X 400 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV", { bom: { LAYING: ["PP FILLER"] } }), "LAYING")).toEqual(["DT-4 6"]);
    expect(routeOf(item("3 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV", { bom: { LAYING: ["PP FILLER"] } }), "LAYING").hold?.code).toBe("J2");
  });
  it("laying for 3 core only", () => expect(htRoutes(item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV"), ALL).some((r) => r.stage === "LAYING")).toBe(false));
  it("H2: inner sheath Extruder 60 up to 185, Extruder 59 above", () => {
    expect(ms(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "INNER")).toEqual(["Extruder 60 6"]);
    expect(ms(item("3 CORE X 240 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "INNER")).toEqual(["Extruder 59 6"]);
  });
  it("H4 / H5: outer sheath by size and armour; aluminium wire on Extruder 36 = J3; STEEL WIRE not said GI = to confirm", () => {
    expect(ms(item("3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "FINISH")).toEqual(["Extruder 60 4", "Extruder 59 4"]);
    expect(ms(item("3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV"), "FINISH")).toEqual(["Extruder 36 9"]);
    const gi = item("3 CORE X 95 SQ. MM. AL/ARM - WIRE (XLPE) - 11 KV", { armour: parseArmour("G.I. STEEL WIRE 4.00 MM"), armourMaterial: "G.I. STEEL WIRE 4.00 MM" });
    expect(ms(gi, "FINISH")).toEqual(["Extruder 36 4"]);
    const steel = item("3 CORE X 95 SQ. MM. AL/ARM - WIRE (XLPE) - 11 KV", { armour: parseArmour("STEEL WIRE 4.00 MM (N)"), armourMaterial: "STEEL WIRE 4.00 MM (N)" });
    expect(routeOf(steel, "FINISH").hold?.code).toBe("Q4");
    const al = item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", { armour: { kind: "wire", aluminium: true, size: null } });
    expect(routeOf(al, "FINISH").hold?.code).toBe("J3");
  });
});

describe("C: armouring machine and rate", () => {
  const strip = parseArmour("STEEL STRIP 4*0.80 MM")!;
  it("C1–C4", () => {
    expect(armouringRoute(strip, 48).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-1 7"]);
    expect(armouringRoute(parseArmour("STEEL WIRE 3.15 MM"), 40).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-4 5"]);
    expect(armouringRoute({ kind: "wire", aluminium: true, size: "2.5" }, 12).choices.map((c) => c.machine)).toEqual(["Armouring 6", "Multistrand 6"]);
    expect(armouringRoute(strip, null).hold?.code).toBe("Q5");
  });
});

// ── The plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
const line = (stage: HtStage, net: number, done: number, bom: string[] = []): HtLine => ({ stage, item: stage, net, done, unit: "KM", bom });
/** A 3-core HT cable of `km` with what each stage has done (cable km; core stages ×3). */
function order(no: string, cable: string, km: number, done: Partial<Record<HtStage, number>> = {}, bom: Partial<Record<HtStage, string[]>> = {}): HtOrderIn {
  const c = /1 CORE/.test(cable) ? 1 : 3;
  const l = (s: HtStage, core: boolean, def: string[]) => line(s, core ? km * c : km, (done[s] ?? 0) * (core ? c : 1), bom[s] ?? def);
  return {
    prodOrder: no, mcNo: "L126Y-1", party: "PARTY", cable, approved: true,
    lines: [
      l("CONDUCTOR", true, ["Aluminium Wire Rod"]), l("INSULATION", true, ["HT XLPE SIOPLASS (SFG)"]), l("TAPING", true, ["Copper Tape - 50 X 0.060 MM"]),
      ...(c === 3 ? [l("LAYING", false, ["PVC FILLER"])] : []), l("INNER", false, ["RP PVC BLACK 1.45"]), l("ARMOURING", false, bom.ARMOURING ?? ["STEEL STRIP 4*0.80 MM (IS)"]), l("FINISH", false, ["PVC COMPOUND"]),
    ],
  };
}
const C11 = "3 CORE X 185 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV";
const run = (orders: HtOrderIn[], lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], lotOf: (o: HtOrderIn, i: number) => string = () => "PL-1", counts = Object.fromEntries(orders.map((o) => [o.cable!, 30]))) =>
  planHt({ input: { pulledAt: "x", orders } as HtInput, lots, orders: orders.map((o, i) => ({ prodOrder: o.prodOrder, lotNo: lotOf(o, i), runOrderInLot: i })), counts, d0: "2026-12-12", days: 60 });

describe("I: the plan", () => {
  // Small enough that Sioplass-01 is never full, so no core goes to Kharagpur (that waits for J5).
  const p = run([order("A", C11, 3), order("B", C11, 1.5)]);
  it("plans the full series, conductor to outer sheath (I1)", () => {
    expect(new Set(p.rows.map((r) => r.stage))).toEqual(new Set(["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"]));
    expect(p.orders.every((o) => o.outerEnd)).toBe(true);
    expect(p.held).toEqual([]);
  });
  it("I2: per order and stage, the cumulative plan never passes what the stage before finished by the day before", () => {
    const chain: HtStage[] = ["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"];
    const core = new Set(["CONDUCTOR", "INSULATION", "TAPING"]);
    for (const o of ["A", "B"])
      for (let i = 1; i < chain.length; i++) {
        const cum = (s: HtStage, d: number) => p.rows.filter((r) => r.prodOrder === o && r.stage === s && r.d <= d).reduce((t, r) => t + r.qty / (core.has(s) ? 3 : 1), 0);
        for (let d = 0; d < 60; d++) expect(cum(chain[i], d)).toBeLessThanOrEqual(cum(chain[i - 1], d - 1) + 1e-6);
      }
  });
  it("I4: no machine works more than one day a day; plan = km / rule rate", () => {
    for (const [, rs] of Map.groupBy(p.rows, (r) => `${r.machine}|${r.d}`)) expect(rs.reduce((s, r) => s + r.share, 0)).toBeLessThanOrEqual(1.002);
    for (const r of p.rows.filter((r) => r.rate)) expect(r.share).toBeCloseTo(r.qty / r.rate!, 2);
  });
  it("I3: the second choice only on a day the first is full", () => {
    const big = run([order("A", C11, 6), order("B", C11, 4)]);
    expect(big.rows.some((r) => r.machine === "Sioplas 3 (KGP)")).toBe(true);
    for (const r of big.rows.filter((r) => r.machine === "Sioplas 3 (KGP)")) {
      const first = big.rows.filter((x) => x.machine === "Sioplass-01" && x.d === r.d).reduce((s, x) => s + x.share, 0);
      expect(first).toBeGreaterThan(0.99);
    }
  });
  it("H1: an extruder doing inner sheath on a day does no outer sheath that day", () => {
    for (const [, rs] of Map.groupBy(p.rows.filter((r) => /Extruder/.test(r.machine)), (r) => `${r.machine}|${r.d}`)) expect(new Set(rs.map((r) => r.stage)).size).toBe(1);
  });
  it("I6: only lots ticked Approved by MD, unless the MD said to include others", () => {
    const lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: false }];
    expect(run([order("A", C11, 6)], lots).rows).toEqual([]);
    expect(planHt({ input: { pulledAt: "x", orders: [order("A", C11, 6)] }, lots, orders: [{ prodOrder: "A", lotNo: "PL-1", runOrderInLot: 1 }], counts: { [C11]: 30 }, allLots: true, d0: "2026-12-12", days: 60 }).rows.length).toBeGreaterThan(0);
  });
  it("I5: an earlier lot's order gets the machine first", () => {
    const q = run([order("A", C11, 6), order("B", C11, 6)], [{ lotNo: "PL-1", runOrder: 2, approvedByMd: true }, { lotNo: "PL-2", runOrder: 1, approvedByMd: true }], (o) => (o.prodOrder === "A" ? "PL-1" : "PL-2"));
    expect(q.rows.find((r) => r.stage === "CONDUCTOR")!.prodOrder).toBe("B");
  });
  it("C5: armouring keeps its size while cable of it is ready or coming, then changes", () => {
    const wire = { ARMOURING: ["STEEL WIRE 1.60 MM (N)"] };
    const q = run([order("A", C11, 3, { CONDUCTOR: 3, INSULATION: 3, TAPING: 3, LAYING: 3, INNER: 3 }), order("W", C11, 3, { CONDUCTOR: 3, INSULATION: 3, TAPING: 3, LAYING: 3, INNER: 3 }, wire), order("B", C11, 2)]);
    const arm = q.rows.filter((r) => r.stage === "ARMOURING" && r.machine === "Armouring No-1");
    const seq = arm.map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1]);
    // A (strip) then B (strip, still coming) before the wire order W, although W's cable was ready first.
    expect(seq).toEqual(["A", "B", "W"]);
    expect(arm.filter((r) => r.labels.some((l) => l.startsWith("Size change"))).map((r) => r.prodOrder)).toEqual(["W"]);
  });
  it("E5: Sioplas 4 (KGP) halts a day on a change between 33 kV and 11 kV; E3 / J5: its core reaches Poly Park after days to confirm", () => {
    const c33 = "3 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV";
    const c11 = "3 CORE X 630 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV";
    const q = run([order("A", c33, 2, { CONDUCTOR: 2 }), order("B", c11, 2, { CONDUCTOR: 2 })]);
    expect(q.rows.some((r) => r.machine === "Sioplas 4 (KGP)" && r.labels.includes("Halt · kV change (E5)"))).toBe(true);
    expect(q.rows.some((r) => r.stage === "TAPING")).toBe(false);
    expect(q.held.filter((h) => h.stage === "TAPING").map((h) => h.code)).toEqual(["J5", "J5"]);
  });
  it("I7: a stage with a machine or rate to confirm is not planned, and what waits on it says so", () => {
    const q = run([order("A", "3 CORE X 400 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV", 2)]);
    expect(q.rows.some((r) => r.stage === "CONDUCTOR")).toBe(false);
    expect(q.held.find((h) => h.stage === "CONDUCTOR")!.code).toBe("J4");
    expect(q.held.find((h) => h.stage === "FINISH")!.text).toMatch(/^Waits for Conductor/);
  });
  it("Q5: no wire / strip count = armouring not planned", () => {
    const q = run([order("A", C11, 2)], undefined, undefined, {});
    expect(q.rows.some((r) => r.stage === "ARMOURING")).toBe(false);
    expect(q.held.find((h) => h.stage === "ARMOURING")!.code).toBe("Q5");
  });
});
