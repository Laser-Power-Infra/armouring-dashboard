import { describe, expect, it } from "vitest";
import seed from "../../prisma/data/card1_rules_v4.json" with { type: "json" };
import { planCard1, ppcOrders } from "../../lib/cards/plan";
import { checkRules, changeValue, RulesSchema, setMachineOrders, setOrderDecision, setRunOrder, type Rules } from "../../lib/cards/rules";
import { pullCheck, type Tables } from "../../lib/cards/sources";

// Card 1 guide v4, section 4, with the MD's rules file v4.
const rules = RulesSchema.parse(seed);
const line = (prodOrder: string, stage: string, sfgCode: string, sfgItem: string, netQty: number, doneQty: number, extra: Partial<Tables["lines"][number]> = {}) => ({
  prodOrder, stage, sfgCode, sfgItem, netQty, doneQty, balance: netQty - doneQty, fgType: "BIG POWER CABLE - ARD", scope: "Kharagpur", sfgBom: sfgCode, ...extra,
});
const order = (prodOrder: string, extra: Partial<Tables["orders"][number]> = {}) => ({
  prodOrder, mcNo: "MC-1", party: "Adani Electricity Mumbai Ltd.", cable: "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE)", sizeSqmm: 300, cores: 3.5, insulation: "XLPE", lotNo: "PL-001", runOrderInLot: 1, supplyFrom: null, ...extra,
});
const cable = (o: string) => [
  line(o, "CONDUCTOR", "C300", "300 SQ. MM. SHAPED CONDUCTOR", 6, 6),
  line(o, "CONDUCTOR", "C150", "150 SQ. MM. SHAPED CONDUCTOR", 2, 2),
  line(o, "INSULATION", "I300", "300 SQ. MM. SHAPED INSULATION CORE - XLPE", 6, 0),
  line(o, "INSULATION", "I150", "150 SQ. MM. SHAPED INSULATION CORE - XLPE", 2, 0),
  line(o, "LAYING", "LAY", "3.5 CORE X 300 SQ. MM. AL/XLPE (LAID)", 2, 0),
  line(o, "INNER", "INN", "3.5 CORE X 300 SQ. MM. AL/XLPE INNER", 2, 0),
  line(o, "ARMOURING", "ARM", "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE) (AR)", 2, 0),
  line(o, "FINISH", "FIN", "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE)", 2, 0),
];
const bom = (sfgBom: string, material: string, kgPerKm: number) => ({ sfgBom, lineNo: 1.001, materialCode: material, material, kgPerKm });
const tables = (over: Partial<Tables> = {}): Tables => ({
  drums: [],
  lots: [{ lotNo: "PL-001", runOrder: 1, approvedByMd: true }, { lotNo: "PL-002", runOrder: 2, approvedByMd: false }],
  orders: [order("P726Y-00001")],
  lines: cable("P726Y-00001"),
  sfgOrders: [],
  bom: [bom("I300", "LT XLPE", 130), bom("I150", "LT XLPE", 80), bom("LAY", "PP FILLER", 10), bom("INN", "PVC CMP 1.48", 100), bom("ARM", "STEEL STRIP 4*0.80 MM (IS)", 875), bom("FIN", "HDPE CMP (QUAD)", 150)],
  rm: [],
  men: [],
  ...over,
});
const plan = (t: Tables, r: Rules = rules) => planCard1(t, "2026-11-27", r);
const brief = (t: Tables, r?: Rules) => plan(t, r).rows.map((x) => `${x.day.slice(8)} ${x.machine} ${x.qty} ${x.unit} ${x.job}`);

describe("Card 1 plan (guide v4)", () => {
  it("moves one cable through every stage, each stage fed only by stock of earlier days", () => {
    expect(brief(tables())).toEqual([
      "27 Extruder 22 6 core km XLPE",
      "27 Extruder 22 2 core km XLPE",
      "28 Laying 5 2 km Laying",
      "29 Extruder 52 2 km Inner sheath (PVC)",
      "30 Armouring 5 2 km Strip 4×0.80",
      "01 Extruder 52 2 km Outer sheath (HDPE)",
    ]);
  });

  it("writes each row with its feed, materials and machine time", () => {
    const p = plan(tables());
    expect(p.rows[0]).toMatchObject({
      process: "Extruder", partyCable: "Adani · 3.5C×300 Al strip XLPE", qty: 6, unit: "core km", sizeCore: "300 sq mm – FULL core",
      material: "LT XLPE 780 kg", materials: [{ material: "LT XLPE", kg: 780 }], feed: "Conductor: ready in stock (6.00 core km)", timeUsed: 0.375,
    });
    expect(p.rows[1].sizeCore).toBe("150 sq mm – HALF core");
    expect(p.rows[2].feed).toBe("Insulated core (full core): from Extruder 22 on 27 Nov | Insulated core (half core): from Extruder 22 on 27 Nov");
    expect(p.periodEnd).toBe("2026-12-01");
    expect(p.bottleneck).toBe("Laying 5"); // 2 km at 3 km a day = 0.67 machine-days, the most of the candidates
  });

  it("lists what is not planned, with the reason", () => {
    const skipped = [order("P726Y-00203"), order("P726Y-00010", { supplyFrom: "Dead stock" }), order("P726Y-00011", { party: "ABJ Engineering" })];
    const t = tables({
      orders: [order("P726Y-00001"), ...skipped, order("P726Y-00012", { lotNo: "PL-002" })],
      lines: [...cable("P726Y-00001"), ...[...skipped, order("P726Y-00012")].flatMap((o) => cable(o.prodOrder))],
    });
    const p = plan(t);
    expect([...new Set(p.rows.map((r) => r.prodOrder))]).toEqual(["P726Y-00001"]);
    expect(p.notPlanned.map((n) => n.reason)).toEqual([
      'Club & Run "Supply from" = Dead stock – not manufactured', // P726Y-00010
      "ABJ order – not made at Kharagpur", // 00011
      'Club & Run "Supply from" = issue from free stock order – not manufactured', // 00203: the MD's decision
      "Not in any approved lot",
    ]);
    expect(p.notPlanned[3].orderText).toBe("1 SFG orders: 012");
  });

  it("runs HT in the MD's sequence, halts one day at a kV change, and cures on Boiler 7 the next day", () => {
    const ht = (o: string) => [line(o, "CONDUCTOR", `C${o}`, "300 SQ. MM. COMPACT CONDUCTOR - IS", 6, 6, { fgType: "HT POWER CABLE - ARD" }), line(o, "INSULATION", `I${o}`, "300 SQ. MM. CORE INSULATED 33kv (CCV/IS)", 6, 0, { fgType: "HT POWER CABLE - ARD" })];
    const t = tables({ orders: [order("P126Y-00745", { party: "Montecarlo Limited", insulation: "XLPE 11 kV" }), order("P126Y-00872", { party: "Jaipur Vidyut Vitran Nigam Limited", insulation: "XLPE 33 kV" })], lines: [...ht("P126Y-00745"), ...ht("P126Y-00872")] });
    const p = plan(t);
    expect(brief(t)).toEqual([
      "27 Sioplas 4 6 core km HT insulation",
      "28 Boiler 7 6 core km Curing, then to Poly Park",
      "29 Sioplas 4 6 core km HT insulation",
      "30 Boiler 7 6 core km Curing, then to Poly Park",
    ]);
    expect(p.rows[0]).toMatchObject({ prodOrder: "P126Y-00872", partyCable: "Jaipur (JVVNL) · 3C×300 Al 33 kV HT core", sizeCore: "300 sq mm – 33 kV core" });
    // 27-Nov-26: the halt is an off day with a note, not a 0-quantity job line.
    expect(p.halts).toEqual([{ machine: "Sioplas 4", day: "2026-11-28", note: "Changeover halt", detail: "33 kV → 11 kV (1-day halt at each 33/11 kV change, MD 20-Nov)" }]);
  });

  it("winds ACSR on drums from the RM Requirement sheet, and says when the drum is not there", () => {
    const acsr = [line("P726Y-00299", "CONDUCTOR", "R80", "ACSR : RACCOON CONDUCTOR - 80 SQ. MM. (6/1/4.09)", 60, 0, { fgType: "7 STRAND" })];
    const o = order("P726Y-00299", { party: "Nucon Switchgears P. Ltd.", cable: "ACSR RACCOON", sizeSqmm: 80, cores: null });
    const withDrum = plan(tables({ orders: [o], lines: acsr, drums: [{ prodOrder: "P726Y-00299", contractNo: "C1", drumCode: "MD0100085", drumSize: "43×15×28×2.25", drumKm: 2.5 }] }));
    expect(withDrum.rows.filter((r) => r.machine === "Skip 8").map((r) => [r.machine, r.qty, r.partyCable, r.feedStatus, r.drumNote])).toEqual([
      ["Skip 8", 40, "Nucon · ACSR Raccoon 80 sq mm", "drum", "Drums: needs 16 drums of MD0100085 · 43×15×28×2.25 (2,500 m) from the yard that day – run only if assembled the day before"],
      ["Skip 8", 20, "Nucon · ACSR Raccoon 80 sq mm", "drum", "Drums: needs 8 drums of MD0100085 · 43×15×28×2.25 (2,500 m) from the yard that day – run only if assembled the day before"],
    ]);
    const noDrum = plan(tables({ orders: [o], lines: acsr }));
    expect(noDrum.rows[0].drumNote).toMatch(/^Drum size not in RM Requirement sheet/);
    expect(noDrum.toConfirm.some((x) => x.includes("P726Y-00299"))).toBe(true);
  });

  it("splits Laser 298's conductor at 30 core km: IS first, then Normal", () => {
    const o = order("P726Y-00298", { party: "Laser Power & Infra Ltd.", sizeSqmm: 10, cores: 2 });
    const l = [line("P726Y-00298", "CONDUCTOR", "C10", "10 SQ. MM. COMPACT CONDUCTOR", 60, 25), line("P726Y-00298", "INSULATION", "I10", "10 SQ. MM. COMPACT INSULATED CORE", 60, 25), line("P726Y-00298", "LAYING", "L10", "2 CORE X 10 (LAID)", 30, 0)];
    const jobs = plan(tables({ orders: [o], lines: l })).rows.filter((r) => r.machine === "Buncher 4" && r.day === "2026-11-27").map((r) => `${r.qty} ${r.job}`);
    expect(jobs).toEqual(["5 Conductor · IS conductor (first 30 core km)", "10 Conductor · Normal conductor (30 core km IS already made)"]);
  });

  it("reads every value from the rules: a changed rate changes the plan", () => {
    const slow = changeValue("layingRoute.Laying 5.ratesKmPerDay.size300", 1)(rules, new Set()).doc as Rules;
    expect(brief(tables(), slow).filter((x) => x.includes("Laying 5"))).toEqual(["28 Laying 5 1 km Laying", "29 Laying 5 1 km Laying"]);
  });

  it("refuses a card from SFG balances older than 18 hours", () => {
    expect(pullCheck("2026-11-26 14:37 IST", new Date("2026-11-27T03:00:00Z")).problem).toBeNull();
    expect(pullCheck("2026-11-25 14:37 IST", new Date("2026-11-26T09:00:00Z")).problem).toMatch(/^Balances are older than 18 hours – card not made/);
  });
});

describe("Card 1 rules edits", () => {
  const known = new Set(["P726Y-00295", "P726Y-00298", "P726Y-00203", "P726Y-00999"]);
  const apply = (e: (r: Rules, k: Set<string>) => { doc: unknown }) => checkRules(e(rules, known).doc, known, rules);

  it("loads the MD's file as it is", () => {
    expect(checkRules(seed, known, rules).machines).toHaveLength(22);
  });

  it("changes one value and refuses a wrong type or an unknown path", () => {
    expect(apply(changeValue("acsr.0.rate", 35)).acsr[0].rate).toBe(35);
    expect(() => apply(changeValue("acsr.0.rate", "fast"))).toThrow(/acsr\.0\.rate/);
    expect(() => apply(changeValue("limits.noSuchLimit", 1))).toThrow(/no rule at/);
  });

  it("refuses an unknown machine or order", () => {
    expect(() => apply(setRunOrder("Skip 99", ["295"]))).toThrow(/unknown machine "Skip 99"/);
    expect(() => apply(setMachineOrders("Extruder 51", ["295", "123"]))).toThrow(/unknown order "123"/);
    expect(() => apply(setOrderDecision("P726Y-00555", { plan: false, reason: "x" }))).toThrow(/unknown order "P726Y-00555"/);
  });

  it("sets run orders, order lists and decisions", () => {
    expect(apply(setRunOrder("MS-14", ["P726Y-00295"])).mdFirst["MS-14"]).toEqual(["295"]);
    expect(apply(setRunOrder("Skip 8", ["115", "299", "300"])).acsr.filter((a) => a.machine === "Skip 8").toSorted((a, b) => a.seq - b.seq).map((a) => a.order)).toEqual(["P726Y-00115", "P726Y-00299", "P726Y-00300"]);
    expect(() => apply(setRunOrder("Skip 8", ["299"]))).toThrow(/give exactly these orders/);
    expect(apply(setMachineOrders("Extruder 51", ["999", "P726Y-00295"])).sheathRoute["Extruder 51"].orders).toEqual(["999", "295"]);
    expect(apply(setOrderDecision("P726Y-00298", { plan: true, reason: "MD 26-Nov" })).orderDecisions.find((d) => d.order === "P726Y-00298")).toMatchObject({ plan: true, conductorSplit: [{ tag: "IS" }, { tag: "Normal" }] });
  });
});

describe("PPC (MD 27-Nov-26)", () => {
  it("takes orders with every SFG stage over 99% done and something open out of the plan", () => {
    const lines = [
      line("A", "FINISH", "F", "f", 148.699, 148), // 99.5%, 0.7 open -> PPC
      line("A", "CONDUCTOR", "C", "c", 0, 0), // empty stage ignored
      line("B", "FINISH", "F", "f", 100, 99), // exactly 99% -> not
      line("B", "CONDUCTOR", "C", "c", 100, 100),
      line("C", "FINISH", "F", "f", 200.85, 116), // 58% -> plan
      line("D", "FINISH", "F", "f", 30, 30), // finished, nothing open -> not
    ];
    const o = (prodOrder: string, fgNet: number, fgDone: number) => ({ prodOrder, mcNo: null, party: null, fgItem: null, orderDate: null, approved: null, fgNet, fgDone });
    expect([...ppcOrders({ lines, sfgOrders: [] })]).toEqual(["A"]);
    // ERP FG produced over 99% also counts (114: 201.073 of 200.85); exactly 99% does not; nothing open in SFG = not PPC.
    expect([...ppcOrders({ lines, sfgOrders: [o("C", 200.85, 201.073), o("B", 100, 99), o("D", 30, 30)] })]).toEqual(["A", "C"]);
  });
});

describe("Deepak's 4 changes (27-Nov-26)", () => {
  it("CR-B-08: never plans the stages the MD marked Complete; lists them as not planned", () => {
    const part = plan(tables({ orders: [order("P726Y-00001", { mdComplete: ["CONDUCTOR", "INSULATION", "LAYING"] })] }));
    expect(part.rows.map((x) => x.machine)).not.toContain("Extruder 22");
    expect(part.rows.map((x) => x.machine)).not.toContain("Laying 5");
    expect(part.notPlanned).toEqual([{ orderText: "Adani P726Y-00001 (PL-001, 3.5C×300 XLPE)", reason: "Complete (MD mark): conductor, insulation, laying" }]);
    expect(part.notPlanned5).toMatchObject([{ prodOrder: "P726Y-00001", kind: "mdComplete", stages: "conductor, insulation, laying" }]);
    const whole = plan(tables({ orders: [order("P726Y-00001", { mdComplete: ["CONDUCTOR", "INSULATION", "LAYING", "INNER", "ARMOURING", "FINISH"] })] }));
    expect(whole.rows).toEqual([]);
    expect(whole.notPlanned[0].reason).toBe("Complete (MD mark)");
  });

  it("CR-D-19: more done on a later stage than on the one before it goes to confirm against Mukesh, balances kept", () => {
    const l = cable("P726Y-00001").map((x) => (x.stage === "LAYING" ? { ...x, doneQty: 0.5, balance: 1.5 } : x.stage === "INNER" ? { ...x, doneQty: 1, balance: 1 } : x));
    const p = plan(tables({ lines: l }));
    expect(p.doubtful).toEqual([{ stages: "Laying / Inner", prodOrder: "P726Y-00001", valueUsed: "Inner done 1.00 km · Laying done 0.50 km" }]);
    expect(p.toConfirm.some((x) => x.includes("Mukesh to confirm"))).toBe(true);
  });

  it("change 2: a WD line on each day a machine it feeds runs, with the rod those jobs need; rod not counted twice", () => {
    const o = "P126Y-00745";
    const l = [line(o, "CONDUCTOR", "C300", "300 SQ. MM. COMPACT CONDUCTOR - IS", 6, 0, { fgType: "HT POWER CABLE - ARD" }), line(o, "INSULATION", "I300", "300 SQ. MM. CORE INSULATED 11kv", 6, 0, { fgType: "HT POWER CABLE - ARD" })];
    const p = plan(tables({ orders: [order(o, { party: "Montecarlo Limited", insulation: "XLPE 11 kV" })], lines: l, bom: [bom("C300", "ALUMINIUM ROD 9.5 MM", 830)] }));
    const cond = p.rows.filter((x) => x.machine !== "WD14" && x.materials?.some((m) => /ROD/.test(m.material)));
    const wd = p.rows.filter((x) => x.machine === "WD14");
    expect(cond.length).toBeGreaterThan(0);
    expect(wd.map((x) => x.day)).toEqual([...new Set(cond.map((x) => x.day))]);
    expect(wd[0]).toMatchObject({ unit: "kg rod", qty: +cond.filter((x) => x.day === wd[0].day).reduce((s, x) => s + x.materials![0].kg, 0).toFixed(2), materials: [], job: "Wire drawing (day shift)" });
  });
});