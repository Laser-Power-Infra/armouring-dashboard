// Poly Park HT cable rules of the MD, version of 12-Dec-26: machine choice, rule rates, to-confirm points and the plan.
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
const C = (sq: number, kv = 11, more = "STRIP") => `3 CORE X ${sq} SQ. MM. AL/ARM - ${more} (XLPE) - ${kv} KV`;

describe("A7, C, D: conductor", () => {
  it("A7: up to 150 sq mm 19 wires, 185 to 300 37, 400 and above 61", () => {
    expect([95, 150, 185, 300, 400, 630].map((s) => conductorClasses(s, false).wires)).toEqual([19, 19, 37, 37, 61, 61]);
  });
  it("C1 + D11: 61 strands on MST-1 only, at 12 (not 16)", () => {
    const r = routeOf(item(C(400, 33)), "CONDUCTOR");
    expect(ms(item(C(400, 33)), "CONDUCTOR")).toEqual(["MST-1 12"]);
    expect(r.hold).toBeNull();
  });
  it("C4 + D11: 300 sq mm MST-2 then MST-1; MST-1 37-strand HT at 12", () => {
    expect(ms(item(C(300)), "CONDUCTOR")).toEqual(["MST-2 15", "MST-1 12"]);
  });
  it("C2: 37 strands MST-2, MST-7, MST-1 (12, D11), MST-6", () => {
    expect(ms(item(C(185)), "CONDUCTOR")).toEqual(["MST-2 15", "MST-7 15", "MST-1 12", "MST-6 15"]);
  });
  it("C5 / C6 + D11: 19 strands on Skip (12+7)-3 / -4 at 65; with taping over the conductor MST-2 / MST-7 at 10", () => {
    expect(ms(item(C(120)), "CONDUCTOR")).toEqual(["Skip (12+7)-3 65", "Skip (12+7)-4 65"]);
    const taped = item(C(120), { bom: { CONDUCTOR: ["Aluminium Wire Rod", "NON CONDUCTIVE WATER SWELLABLE TAPE 25 * 0.3 MM"] } });
    expect(ms(taped, "CONDUCTOR")).toEqual(["MST-2 10", "MST-7 10"]);
  });
});

describe("E: HT insulation", () => {
  it("E3 + E4: lines and rates by kV and size", () => {
    expect(ms(item(C(300, 33)), "INSULATION")).toEqual(["CCV Line 6", "Sioplas 4 (KGP) 6"]);
    expect(ms(item(C(150, 33)), "INSULATION")).toEqual(["Sioplas 4 (KGP) 6"]);
    expect(ms(item(C(400)), "INSULATION")).toEqual(["Sioplas 4 (KGP) 10", "CCV Line 8"]);
    expect(ms(item(C(185)), "INSULATION")).toEqual(["Sioplass-01 15", "Sioplas 3 (KGP) 12"]);
    expect(ms(item(C(240)), "INSULATION")).toEqual(["Sioplass-01 12", "Sioplas 3 (KGP) 12"]);
  });
});

describe("F: HT taping (12-Dec-26)", () => {
  it("F1: variety from the taping BOM", () => {
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM"])).toBe("COPPER");
    expect(tapingOf(["copper tape - 50 x 0.06 mm", "SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.3 MM"])).toBe("COPPER_WS");
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM", "SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("COPPER_SC");
    expect(tapingOf(["Polyster Tape 50 MM * 0.05", "SEMI CONDUCTIVE WATER SWELLABLE TAPE", "copper tape"])).toBe("THREE");
    expect(tapingOf(["SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("SC_ONLY");
  });
  it("F3: machines and rates by variety and kV", () => {
    const t = (cable: string, tapes: string[]) => ms(item(cable, { bom: { TAPING: tapes } }), "TAPING");
    expect(t(C(185), ["copper tape"])).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
    expect(t(C(185, 33), ["copper tape"])).toEqual(["Taping No-2 12", "Taping No-1 12", "Taping No-3 12"]);
    expect(t(C(185), ["copper tape", "WATER SWELLABLE TAPE"])).toEqual(["Taping No-1 6", "Taping No-3 6"]);
    expect(t(C(185), ["copper tape", "SEMI CONDUCTING TAPE"])).toEqual(["Taping No-1 12", "Taping No-3 12"]);
    expect(t(C(185), ["Polyster Tape", "WATER SWELLABLE TAPE", "copper tape"])).toEqual(["Taping No-1 6"]);
    expect(t(C(185), ["SEMI CONDUCTING TAPE"])).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
  });
  it("L2: 33 kV with water swellable tape at 6", () => expect(ms(item(C(185, 33), { bom: { TAPING: ["copper tape", "WATER SWELLABLE TAPE"] } }), "TAPING")).toEqual(["Taping No-1 6", "Taping No-3 6"]));
  it("F4: Taping No-3 takes 33 kV only up to 185 sq mm; 11 kV any size", () => {
    expect(ms(item(C(300, 33)), "TAPING")).toEqual(["Taping No-2 12", "Taping No-1 12"]);
    expect(ms(item(C(400)), "TAPING")).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
  });
});

describe("G, H: laying and sheathing", () => {
  it("G2 / G3 / G4: PP filler follows the same rule as any item", () => {
    expect(ms(item(C(185)), "LAYING")).toEqual(["DT-3 8", "DT-4 7"]);
    expect(ms(item(C(150, 33), { bom: { LAYING: ["PP FILLER"] } }), "LAYING")).toEqual(["DT-3 8"]);
    expect(ms(item(C(400), { bom: { LAYING: ["PP FILLER"] } }), "LAYING")).toEqual(["DT-4 6"]);
  });
  it("laying for 3 core only", () => expect(htRoutes(item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV"), ALL).some((r) => r.stage === "LAYING")).toBe(false));
  it("H3: inner sheath Extruder 60 up to 185, Extruder 59 above", () => {
    expect(ms(item(C(185)), "INNER")).toEqual(["Extruder 60 6"]);
    expect(ms(item(C(240)), "INNER")).toEqual(["Extruder 59 6"]);
  });
  it("H4 + H5: STEEL WIRE = GI wire → Extruder 36 at 4, any size; strip above 185 Extruder 36 at 9", () => {
    expect(ms(item(C(185)), "FINISH")).toEqual(["Extruder 60 4", "Extruder 59 4"]);
    expect(ms(item(C(300)), "FINISH")).toEqual(["Extruder 36 9"]);
    const steel = item(C(95, 11, "WIRE"), { armour: parseArmour("STEEL WIRE 4.00 MM (N)"), armourMaterial: "STEEL WIRE 4.00 MM (N)" });
    expect(ms(steel, "FINISH")).toEqual(["Extruder 36 4"]);
    const al = item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", { armour: { kind: "wire", aluminium: true, size: null } });
    expect(routeOf(al, "FINISH").hold?.code).toBe("Q1");
  });
});

describe("B3, B4, I1: armouring machine and rate", () => {
  const strip = parseArmour("STEEL STRIP 4*0.80 MM")!;
  it("machines by armour and count", () => {
    expect(armouringRoute(strip, 48).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-1 7"]);
    expect(armouringRoute(parseArmour("STEEL WIRE 3.15 MM"), 40).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-4 5"]);
    expect(armouringRoute({ kind: "wire", aluminium: true, size: "2.5" }, 12).choices.map((c) => c.machine)).toEqual(["Armouring No-6", "Multistrand 6"]);
    expect(armouringRoute(strip, null).hold?.code).toBe("Q5");
  });
});

// ── The plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
const line = (stage: HtStage, net: number, done: number, bom: string[], hod: string | null): HtLine => ({ stage, item: stage, net, done, unit: "KM", bom, hod });
/** A 3-core HT cable of `km` with what each stage has done (cable km; core stages ×3). */
function order(no: string, cable: string, km: number, done: Partial<Record<HtStage, number>> = {}, more: { arm?: string[]; hod?: string; cond?: string } = {}): HtOrderIn {
  const c = /1 CORE/.test(cable) ? 1 : 3;
  const l = (s: HtStage, core: boolean, bom: string[]) => line(s, core ? km * c : km, (done[s] ?? 0) * (core ? c : 1), bom, s === "CONDUCTOR" || s === "INSULATION" ? (more.hod ?? null) : null);
  const cond = { ...l("CONDUCTOR", true, ["Aluminium Wire Rod"]), item: more.cond ?? `${/X (\d+)/.exec(cable)![1]} SQ. MM. COMPACT CONDUCTOR - GENERAL` };
  return {
    prodOrder: no, mcNo: "L126Y-1", party: "PARTY", cable, approved: true,
    lines: [
      cond, l("INSULATION", true, ["HT XLPE SIOPLASS (SFG)"]), l("TAPING", true, ["Copper Tape - 50 X 0.060 MM"]),
      ...(c === 3 ? [l("LAYING", false, ["PVC FILLER"])] : []), l("INNER", false, ["RP PVC BLACK 1.45"]), l("ARMOURING", false, more.arm ?? ["STEEL STRIP 4*0.80 MM (IS)"]), l("FINISH", false, ["PVC COMPOUND"]),
    ],
  };
}
const C11 = C(185);
const run = (orders: HtOrderIn[], lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], lotOf: (o: HtOrderIn, i: number) => string = () => "PL-1", counts = Object.fromEntries(orders.map((o) => [o.cable!, 30]))) =>
  planHt({ input: { pulledAt: "x", orders } as HtInput, lots, orders: orders.map((o, i) => ({ prodOrder: o.prodOrder, lotNo: lotOf(o, i), runOrderInLot: i })), counts, d0: "2026-12-12", days: 60 });

describe("J: the plan", () => {
  // Small enough that Sioplass-01 is never full.
  const p = run([order("A", C11, 3), order("B", C11, 1.5)]);
  it("plans the full series, conductor to outer sheath (B10)", () => {
    expect(new Set(p.rows.map((r) => r.stage))).toEqual(new Set(["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"]));
    expect(p.orders.every((o) => o.outerEnd)).toBe(true);
    expect(p.held).toEqual([]);
  });
  it("J2: per order and stage, the cumulative plan never passes what the stage before finished by the day before", () => {
    const chain: HtStage[] = ["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"];
    const core = new Set(["CONDUCTOR", "INSULATION", "TAPING"]);
    for (const o of ["A", "B"])
      for (let i = 1; i < chain.length; i++) {
        const cum = (s: HtStage, d: number) => p.rows.filter((r) => r.prodOrder === o && r.stage === s && r.d <= d).reduce((t, r) => t + r.qty / (core.has(s) ? 3 : 1), 0);
        for (let d = 0; d < 60; d++) expect(cum(chain[i], d)).toBeLessThanOrEqual(cum(chain[i - 1], d - 1) + 1e-6);
      }
  });
  it("J1: no machine works more than one day a day; plan = km / rule rate", () => {
    for (const [, rs] of Map.groupBy(p.rows, (r) => `${r.machine}|${r.d}`)) expect(rs.reduce((s, r) => s + r.share, 0)).toBeLessThanOrEqual(1.002);
    for (const r of p.rows.filter((r) => r.rate)) expect(r.share).toBeCloseTo(r.qty / r.rate!, 2);
  });
  it("J1: the second choice only on a day the first is full; J4: Kharagpur-line core is taken as available", () => {
    const big = run([order("A", C11, 6), order("B", C11, 4)]);
    expect(big.rows.some((r) => r.machine === "Sioplas 3 (KGP)")).toBe(true);
    for (const r of big.rows.filter((r) => r.machine === "Sioplas 3 (KGP)")) {
      const first = big.rows.filter((x) => x.machine === "Sioplass-01" && x.d === r.d).reduce((s, x) => s + x.share, 0);
      expect(first).toBeGreaterThan(0.99);
      expect(r.labels).toContain("Kharagpur line · K2 to confirm");
    }
    expect(big.orders.every((o) => o.outerEnd)).toBe(true);
  });
  it("H2: an extruder doing inner sheath on a day does no outer sheath that day", () => {
    for (const [, rs] of Map.groupBy(p.rows.filter((r) => /Extruder/.test(r.machine)), (r) => `${r.machine}|${r.d}`)) expect(new Set(rs.map((r) => r.stage)).size).toBe(1);
  });
  it("A5: only lots ticked Approved by MD, unless the MD said to include others", () => {
    const lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: false }];
    expect(run([order("A", C11, 3)], lots).rows).toEqual([]);
    expect(planHt({ input: { pulledAt: "x", orders: [order("A", C11, 3)] }, lots, orders: [{ prodOrder: "A", lotNo: "PL-1", runOrderInLot: 1 }], counts: { [C11]: 30 }, allLots: true, d0: "2026-12-12", days: 60 }).rows.length).toBeGreaterThan(0);
  });
  it("under production (Puja 12-Dec-26): started orders run first, furthest stage first; not started and finished ones wait for a lot", () => {
    const ready = { CONDUCTOR: 2, INSULATION: 2, TAPING: 2, LAYING: 2, INNER: 2 };
    const orders = [order("N", C11, 2), order("C", C11, 2, { CONDUCTOR: 1 }), order("A", C11, 2, ready), order("F", C11, 2, { ...ready, ARMOURING: 2, FINISH: 2 })];
    const q = planHt({ input: { pulledAt: "x", orders }, lots: [], orders: [], counts: { [C11]: 30 }, d0: "2026-12-12", days: 60, ongoing: true });
    expect(q.orders.map((o) => `${o.prodOrder} ${o.lotNo}`)).toEqual(["A Under production", "C Under production"]);
    expect(q.rows.find((r) => r.stage === "ARMOURING")).toMatchObject({ prodOrder: "A", d: 0 });
    expect(q.orders.every((o) => o.outerEnd)).toBe(true);
    expect(planHt({ input: { pulledAt: "x", orders }, lots: [], orders: [], counts: {}, d0: "2026-12-12", days: 5 }).rows).toEqual([]);
  });
  it("lot order: an earlier lot's order gets the machine first", () => {
    const q = run([order("A", C11, 3), order("B", C11, 3)], [{ lotNo: "PL-1", runOrder: 2, approvedByMd: true }, { lotNo: "PL-2", runOrder: 1, approvedByMd: true }], (o) => (o.prodOrder === "A" ? "PL-1" : "PL-2"));
    expect(q.rows.find((r) => r.stage === "CONDUCTOR")!.prodOrder).toBe("B");
  });
  it("I2: armouring keeps its size while cable of it is ready or coming, then changes", () => {
    const ready = { CONDUCTOR: 3, INSULATION: 3, TAPING: 3, LAYING: 3, INNER: 3 };
    const q = run([order("A", C11, 3, ready), order("W", C11, 3, ready, { arm: ["STEEL WIRE 1.60 MM (N)"] }), order("B", C11, 2)]);
    const arm = q.rows.filter((r) => r.stage === "ARMOURING" && r.machine === "Armouring No-1");
    expect(arm.map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1])).toEqual(["A", "B", "W"]);
    expect(arm.filter((r) => r.labels.some((l) => l.startsWith("Size change"))).map((r) => r.prodOrder)).toEqual(["W"]);
  });
  it("E4: Sioplas 4 (KGP) halts a day on a change between 33 kV and 11 kV", () => {
    const q = run([order("A", C(150, 33), 2, { CONDUCTOR: 2 }), order("B", C(630), 2, { CONDUCTOR: 2 })]);
    expect(q.rows.some((r) => r.machine === "Sioplas 4 (KGP)" && r.labels.includes("Halt · kV change (E4)"))).toBe(true);
  });
  it("E2 + J4: Kharagpur HOD up to core – conductor and insulation not planned, taping starts on core taken as available", () => {
    const q = run([order("K", C11, 2, {}, { hod: "MUKESH SHARMA" })]);
    expect(q.rows.some((r) => r.stage === "CONDUCTOR" || r.stage === "INSULATION")).toBe(false);
    expect(q.rows.find((r) => r.stage === "TAPING")!).toMatchObject({ d: 0, feed: "Core · Kharagpur (E2)" });
    expect(q.orders[0].core).toBe("Kharagpur (HOD MUKESH SHARMA)");
    expect(q.orders[0].outerEnd).not.toBeNull();
  });
  it("Kharagpur core by transfer challan: taping takes what is at Poly Park on day 1, the rest from day 2", () => {
    const o = order("K", C11, 2, { CONDUCTOR: 2, INSULATION: 2 }, { hod: "MUKESH SHARMA" });
    const item = o.lines.find((l) => l.stage === "INSULATION")!.item;
    const q = planHt({
      input: { pulledAt: "x", orders: [o] }, lots: [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], orders: [{ prodOrder: "K", lotNo: "PL-1", runOrderInLot: 1 }],
      counts: { [C11]: 30 }, d0: "2026-12-12", days: 60, transfers: { [item]: { km: 1.5, rows: 1, last: { voucher: "L126D11-007", date: "2026-12-11" } } },
    });
    const tap = q.rows.filter((r) => r.stage === "TAPING");
    expect(tap[0]).toMatchObject({ d: 0, qty: 1.5, feed: "Core · Kharagpur · challan L126D11-007 (2026-12-11)" });
    expect(tap[1]).toMatchObject({ d: 1, feed: "Core · Kharagpur · not at Poly Park yet (curing, truck load to confirm)" });
    expect(q.orders[0].core).toBe("Kharagpur (HOD MUKESH SHARMA) · at Poly Park by challan: 1.5 core km");
  });
  it("E5: a long-run line finishes the ready core of its run group, then changes with half a day", () => {
    const gen = "185 SQ. MM. COMPACT CONDUCTOR - GENERAL";
    const is = "185 SQ. MM. COMPACT CONDUCTOR - IS";
    const q = run([order("G1", C11, 1, { CONDUCTOR: 1 }, { cond: gen }), order("I1", C11, 1, { CONDUCTOR: 1 }, { cond: is }), order("G2", C11, 1, { CONDUCTOR: 1 }, { cond: gen })]);
    const ins = q.rows.filter((r) => r.machine === "Sioplass-01");
    // G1 and G2 (same group) before I1, though I1 comes before G2 in lot order; then one change of ½ day.
    expect(ins.filter((r) => r.prodOrder !== "–").map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1])).toEqual(["G1", "G2", "I1"]);
    const change = ins.filter((r) => r.labels.some((l) => l.startsWith("Run change")));
    expect(change.map((r) => r.share)).toEqual([0.5]);
    expect(change[0].labels[0]).toContain("K3");
  });
  it("curing (Puja 12-Dec-26): Sioplass-01 core goes to taping only after 1 day of curing; Kharagpur curing to confirm", () => {
    const q = run([order("A", C11, 1, { CONDUCTOR: 1 })]);
    const ins = q.rows.find((r) => r.stage === "INSULATION")!;
    const tap = q.rows.find((r) => r.stage === "TAPING")!;
    expect(ins).toMatchObject({ machine: "Sioplass-01", d: 0 });
    expect(ins.labels).toContain("Curing 1 day before taping");
    expect(tap.d).toBe(2);
    expect(tap.feed).toBe("Insulation · Sioplass-01 · 2026-12-12 · cured 1 day");
    const big = run([order("A", C11, 6), order("B", C11, 4)]);
    for (const r of big.rows.filter((r) => r.machine === "Sioplas 3 (KGP)")) expect(r.labels.some((l) => l.startsWith("Kharagpur curing (recipe hours)"))).toBe(true);
  });
  it("J5: every line says where its input comes from", () => {
    expect(p.rows.every((r) => r.feed.length > 1)).toBe(true);
    expect(p.rows.find((r) => r.stage === "CONDUCTOR")!.feed).toBe("Aluminium rod · store");
    expect(p.rows.find((r) => r.stage === "INSULATION")!.feed).toBe("Conductor · MST-2 · 2026-12-12");
  });
  it("a stage on hold is not planned, and what waits on it says so", () => {
    const o = order("A", C11, 2, { CONDUCTOR: 2, INSULATION: 2 });
    o.lines.find((l) => l.stage === "TAPING")!.bom = ["Polyster Tape 50 MM * 0.05"];
    const q = run([o]);
    expect(q.rows.some((r) => r.stage === "TAPING")).toBe(false);
    expect(q.held.find((h) => h.stage === "TAPING")!.code).toBe("Q3");
    expect(q.held.find((h) => h.stage === "FINISH")!.text).toMatch(/^Waits for Taping/);
  });
  it("D11: 400 sq mm conductor is planned on MST-1 at 12", () => {
    const q = run([order("A", C(400, 33), 2)]);
    expect(q.rows.find((r) => r.stage === "CONDUCTOR")).toMatchObject({ machine: "MST-1", rate: 12 });
  });
  it("B6: aluminium armour without a size is not armoured until its IS size is worked out", () => {
    const q = run([order("A", "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", 2, { CONDUCTOR: 2, INSULATION: 2, TAPING: 2, INNER: 2 }, { arm: ["Aluminium Wire Rod"] })]);
    expect(q.held.find((h) => h.stage === "ARMOURING")!.code).toBe("B6");
    expect(q.held.find((h) => h.stage === "ARMOURING")!.text).toContain("IS 7098 Part 2");
  });
  it("B5: no wire / strip count = armouring not planned", () => {
    const q = run([order("A", C11, 2)], undefined, undefined, {});
    expect(q.held.find((h) => h.stage === "ARMOURING")!.code).toBe("Q5");
  });
});
