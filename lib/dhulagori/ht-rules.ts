// Poly Park (Dhulagarh) HT cable rules of the MD (Deepak Goel), version of 12-Dec-2026:
// docs/polypark_ht_planning_rules_12-Dec-26.md → prisma/data/polypark_ht_rules.json.
// Pure functions: for one order and one stage, the machines in order of choice and the rule rate on each. Nothing is
// filled from Kharagpur records or past output: a machine or rate the rules do not give is "to confirm" (Q…), and the
// K points of the rules are shown, never built in as final logic.
import rules from "../../prisma/data/polypark_ht_rules.json" with { type: "json" };
import type { Armour } from "../club/polypark.ts";

export const HT_RULES = rules;
export const HT_RULESET = `${rules.ruleset} v${rules.version} (${rules.approvedBy}, ${rules.date})`;

/**
 * The HT stages the plan runs (A6). SFG's CONDUCTING TAPE stage is done with the conductor on the conductor machine,
 * no separate time and never on a taping machine (C12), so it is no stage of its own here.
 */
export const HT_STAGES = ["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"] as const;
export type HtStage = (typeof HT_STAGES)[number];
export const STAGE_LABEL: Record<HtStage, string> = {
  CONDUCTOR: "Conductor", INSULATION: "Insulation", TAPING: "Taping", LAYING: "Laying", INNER: "Inner sheath", ARMOURING: "Armouring", FINISH: "Outer sheath",
};
/** J3: core km up to taping; cable km from laying. */
export const CORE_STAGES = new Set<HtStage>(["CONDUCTOR", "INSULATION", "TAPING"]);
export const unitOf = (s: HtStage) => (CORE_STAGES.has(s) ? "core km" : "cable km");

/** Codes of what cannot be planned. K… = the MD's own to-confirm points; Q… = a value the rules or SFG do not give. */
export const HOLD = { B6: "B6", K1: "K1", K2: "K2", K3: "K3", K5: "K5", K7: "K7", noRate: "Q1", noMachine: "Q2", noData: "Q3", count: "Q5" } as const;
export const HOLD_TEXT: Record<string, string> = {
  ...Object.fromEntries(rules.toConfirm.map(([c, t]) => [c, t])),
  B6: "Aluminium armour size and count come from the IS (B6): the diameter under armour (B6b) and the armour for it (B6c) need the IS construction tables, not loaded in the app yet.",
  Q1: "Rate to confirm: the rules give no rate, or two different rates, for this item on this machine.",
  Q2: "Machine to confirm: no machine rule covers this item.",
  Q3: "Not in SFG: the item name or BOM does not give what the rule needs.",
  Q5: "Wire / strip count to confirm: none filled on the Strip-Wire Count tab (B5).",
};

export type Hold = { code: string; text: string };
export type Choice = { machine: string; rate: number | null; why: string };
export type Route = { stage: HtStage; classes: string[]; rule: string; choices: Choice[]; hold: Hold | null };

type Table = { classes: Record<string, string>; choice: { code: string; classes: string[]; machines: string[]; over?: string[] }[]; rates: (string | number)[][]; /** a class whose rate replaces another's on the same machine (D11) */ rateOver?: Record<string, string[]> };

const hold = (code: string, extra?: string): Hold => ({ code, text: extra ? `${HOLD_TEXT[code] ?? code} ${extra}` : (HOLD_TEXT[code] ?? code) });

/**
 * The machines of a set of classes: every choice row whose classes match, less the rows another matching row replaces
 * ("over": 300 sq mm over 37 strands, taping over 19 strands, GI wire over size); a machine must be in every row left.
 */
export function machinesOf(t: Table, classes: string[]) {
  const hit = t.choice.filter((r) => r.classes.some((c) => classes.includes(c)));
  const left = hit.filter((r) => !hit.some((o) => o.over?.includes(r.code)));
  if (!left.length) return null;
  return { codes: left.map((r) => r.code), machines: left[0].machines.filter((m) => left.every((r) => r.machines.includes(m))) };
}

/** The rule rate of a machine for a set of classes: one value, or null when none or two different ones apply (D11 settles two). */
export function rateOf(t: Table, machine: string, classes: string[]): { rate: number | null; why: string } {
  const hit = t.rates.filter(([m, c]) => (m === machine || (m === "*Taping" && machine.startsWith("Taping"))) && classes.includes(String(c)));
  const replaced = new Set(hit.flatMap(([, c]) => t.rateOver?.[String(c)] ?? []));
  const rows = hit.filter(([, c]) => !replaced.has(String(c)));
  const values = [...new Set(rows.map((r) => Number(r[2])))];
  const label = (c: unknown) => t.classes[String(c)] ?? String(c);
  if (values.length === 1) return { rate: values[0], why: rows.map((r) => label(r[1])).join(" · ") };
  if (!values.length) return { rate: null, why: "no rate given" };
  return { rate: null, why: `rates differ: ${rows.map((r) => `${r[2]} (${label(r[1])})`).join(" or ")}` };
}

function route(stage: HtStage, t: Table, classes: string[], drop: string[] = []): Route {
  const m = machinesOf(t, classes);
  const machines = (m?.machines ?? []).filter((x) => !drop.includes(x));
  if (!m || !machines.length) return { stage, classes, rule: m?.codes.join(" + ") ?? "–", choices: [], hold: hold(HOLD.noMachine, classes.map((c) => t.classes[c] ?? c).join(" · ")) };
  const choices = machines.map((machine) => ({ machine, ...rateOf(t, machine, classes) }));
  const first = choices[0];
  return { stage, classes, rule: m.codes.join(" + "), choices, hold: first.rate === null ? hold(HOLD.noRate, `${first.machine}: ${first.why}.`) : null };
}

// ── What the SFG names and BOMs say (read, never worked out from anything else) ──────────────────────────────

/** "3 CORE X 400 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV" → 33. */
export const kvOf = (cable: string | null) => {
  const m = /(\d+(?:\.\d+)?)\s*KV\b/i.exec(cable ?? "");
  return m ? Number(m[1]) : null;
};
export const sqmmOf = (text: string | null) => {
  const m = /(\d+(?:\.\d+)?)\s*SQ\.?\s*MM/i.exec(text ?? "");
  return m ? Number(m[1]) : null;
};
export const coresOf = (cable: string | null) => {
  const m = /(\d+(?:\.\d+)?)\s*CORE/i.exec(cable ?? "");
  return m ? Number(m[1]) : null;
};

export type Taping = "THREE" | "COPPER" | "COPPER_WS" | "COPPER_SC" | "SC_ONLY";
/** F1: the taping variety from the taping-stage BOM. null = a mix the rules do not name. */
export function tapingOf(bom: string[]): Taping | null {
  const has = (re: RegExp) => bom.some((b) => re.test(b));
  const copper = has(/COPPER\s*TAPE/i);
  const ws = has(/WATER\s*SWELL/i);
  const sc = bom.some((b) => /SEMI\s*CONDUCT/i.test(b) && !/WATER\s*SWELL/i.test(b));
  const poly = has(/POLYE?STER/i);
  if (copper && ws && poly && !sc) return "THREE";
  if (poly) return null;
  if (copper && ws && !sc) return "COPPER_WS";
  if (copper && sc && !ws) return "COPPER_SC";
  if (copper && !ws && !sc) return "COPPER";
  if (!copper && sc && !ws) return "SC_ONLY";
  return null;
}

/** B6a: the IS and Part of an item, by backward mapping from the FG item name (XLPE … 33 KV → IS 7098 Part 2). null = not mapped. */
export function isOfItem(cable: string | null) {
  const kv = kvOf(cable);
  return /XLPE/i.test(cable ?? "") && kv !== null && kv >= 3.3 && kv <= 33 ? "IS 7098 Part 2" : null;
}

/** C6 "taping over the conductor (from BOM)": a tape line in the conductor-stage BOM. */
export const conductorTaped = (bom: string[]) => bom.some((b) => /TAPE/i.test(b));
/** E2: a Kharagpur HOD (Mukesh Sharma, Kamalesh Sharma) up to core. */
export const kgpHod = (hod: string | null | undefined) => /MUKESH|KAM+A?LESH/i.test(hod ?? "");

// ── Routes per stage ──────────────────────────────────────────────────────────────────────────────────────────────

/** What a route needs to know about an HT cable order. */
export type HtItem = {
  cable: string | null;
  kv: number | null;
  sqmm: number | null;
  cores: number | null;
  /** Materials of each stage's BOM. */
  bom: Partial<Record<HtStage, string[]>>;
  armour: Armour | null;
  armourMaterial: string | null;
  /** Wire / strip count from the Strip-Wire Count tab (B5), else null. */
  count: number | null;
};

/** A7: wires of an HT cable conductor – up to 150 sq mm 19, 185 to 300 37, 400 and above 61. */
export const htWires = (sqmm: number) => (sqmm <= 150 ? 19 : sqmm <= 300 ? 37 : 61);

/** C + D: the classes of an HT cable conductor. */
export function conductorClasses(sqmm: number, taped: boolean) {
  const w = htWires(sqmm);
  const c: string[] = [];
  if (w === 61) c.push("S61");
  if (w === 37) c.push("S37");
  if (w === 19) c.push(taped ? "S19_TAPED" : "S19_CABLE");
  if (sqmm === 300) c.push("SQ300");
  if (sqmm <= 300) c.push("HT_LE300");
  if (w >= 37) c.push("HT_37_61");
  return { wires: w, classes: c };
}

const conductorRoute = (it: HtItem): Route => {
  if (it.sqmm === null) return { stage: "CONDUCTOR", classes: [], rule: "A7", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") };
  return route("CONDUCTOR", rules.conductor, conductorClasses(it.sqmm, conductorTaped(it.bom.CONDUCTOR ?? [])).classes);
};

/** E3 + E4. */
export function insulationClasses(kv: number, sqmm: number) {
  if (kv === 33) return ["KV33", sqmm < 240 ? "KV33_LT240" : sqmm <= 400 ? "KV33_240_400" : "KV33_GT400"];
  if (kv === 11) return ["KV11", sqmm > 400 ? "KV11_GT400" : sqmm === 400 ? "KV11_400" : "KV11_LT400", sqmm > 185 ? "KV11_GT185" : "KV11_LE185"];
  return [];
}
const insulationRoute = (it: HtItem): Route =>
  it.kv === null || it.sqmm === null ? { stage: "INSULATION", classes: [], rule: "E3", choices: [], hold: hold(HOLD.noData, "kV or size not in the item name.") } : route("INSULATION", rules.insulation, insulationClasses(it.kv, it.sqmm));

/** F3 + F4: one pass on one machine; Taping No-3 takes 33 kV only up to 185 sq mm. */
const tapingRoute = (it: HtItem): Route => {
  const v = tapingOf(it.bom.TAPING ?? []);
  if (!v) return { stage: "TAPING", classes: [], rule: "F1", choices: [], hold: hold(HOLD.noData, `Taping BOM: ${(it.bom.TAPING ?? []).join(" · ") || "none"}.`) };
  if (it.kv !== 11 && it.kv !== 33) return { stage: "TAPING", classes: [], rule: "F3", choices: [], hold: hold(HOLD.noData, "kV not in the item name.") };
  const cls = v === "COPPER" ? (it.kv === 11 ? "COPPER_11" : "COPPER_33") : v;
  const no3 = it.kv === 33 && (it.sqmm === null || it.sqmm > rules.taping.no3Max33kvSqmm);
  return route("TAPING", rules.taping, [cls], no3 ? ["Taping No-3"] : []);
};

/** G2 + G4; PP filler items follow the same rule on DT-3 and DT-4 (G3). */
const layingRoute = (it: HtItem): Route => {
  if (it.kv === null || it.sqmm === null) return { stage: "LAYING", classes: [], rule: "G2", choices: [], hold: hold(HOLD.noData, "kV or size not in the item name.") };
  const size = it.kv === 11 ? (it.sqmm <= 300 ? "KV11_LE300" : "KV11_GT300") : it.kv === 33 ? (it.sqmm <= 185 ? "KV33_LE185" : "KV33_GT185") : null;
  return route("LAYING", rules.laying, size ? [size] : []);
};

/** H3. Pressure inner sheath cannot be recognised yet (K5), so its rule is not applied. */
const innerRoute = (it: HtItem): Route =>
  it.sqmm === null ? { stage: "INNER", classes: [], rule: "H3", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") } : route("INNER", rules.inner, [it.sqmm <= 185 ? "LE185" : "GT185"]);

/** H4 + H5: STEEL WIRE armour in the BOM is GI wire armour. */
const outerRoute = (it: HtItem): Route => {
  if (it.sqmm === null) return { stage: "FINISH", classes: [], rule: "H4", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") };
  const a = it.armour;
  const classes = [it.sqmm <= 185 ? "LE185" : "GT185"];
  if (a?.kind === "strip" && it.sqmm > 185) classes.push("GT185_STRIP");
  if (a?.kind === "wire" && !a.aluminium) classes.push("GI_WIRE");
  if (a?.kind === "wire" && a.aluminium) classes.push("AL_WIRE");
  return route("FINISH", rules.outer, classes);
};

/** B3, B4, I1: armouring machines in order of choice for an armour and its wire / strip count. */
export function armouringRoute(a: Armour | null, count: number | null): Route {
  const R = rules.armouring;
  const base = { stage: "ARMOURING" as const, classes: a ? [a.kind] : [] };
  const no = (code: string, extra?: string): Route => ({ ...base, rule: "B3 / B4", choices: [], hold: hold(code, extra) });
  if (!a || a.kind === "tape") return no(HOLD.noData, "Armour (wire / strip) not in the armouring BOM.");
  if (count === null) return no(HOLD.count);
  const rate = a.kind === "wire" ? R.rates.wire : R.rates.strip;
  const ch = (rule: string, ms: string[]): Route => ({ ...base, rule, choices: ms.map((machine) => ({ machine, rate, why: `${a.kind} armouring (I1)` })), hold: null });
  if (count > R.no4MaxCount) return no(HOLD.noMachine, `${count} wires / strips: above ${R.no4MaxCount}.`);
  if (a.aluminium) return count <= R.aluminiumSmallMax ? ch("B4", ["Armouring No-6", "Multistrand 6"]) : count <= R.no1MaxCount ? ch("B4", ["Armouring No-1"]) : ch("B4", ["Armouring No-4"]);
  if (a.kind === "strip") return count <= R.no1MaxCount ? ch("B3", ["Armouring No-1"]) : ch("B3", ["Armouring No-4"]);
  const mm = Number(a.size);
  if (!a.size || !Number.isFinite(mm)) return no(HOLD.noData, "Wire size not in the armouring BOM.");
  if (mm > R.no4MaxWireMm) return no(HOLD.noMachine, `${mm} mm wire: above ${R.no4MaxWireMm} mm.`);
  // What No-1 can run is not put on No-4.
  return mm <= R.no1MaxWireMm && count <= R.no1MaxCount ? ch("B3", ["Armouring No-1"]) : ch("B3", ["Armouring No-4"]);
}

/** Every stage's route for an order, for the stages it has (laying 3 core only). */
export function htRoutes(it: HtItem, stages: Set<HtStage>): Route[] {
  const out: Route[] = [];
  if (stages.has("CONDUCTOR")) out.push(conductorRoute(it));
  if (stages.has("INSULATION")) out.push(insulationRoute(it));
  if (stages.has("TAPING")) out.push(tapingRoute(it));
  if (stages.has("LAYING") && it.cores === 3) out.push(layingRoute(it));
  if (stages.has("INNER")) out.push(innerRoute(it));
  if (stages.has("ARMOURING")) out.push(armouringRoute(it.armour, it.count));
  if (stages.has("FINISH")) out.push(outerRoute(it));
  return out;
}

/** Rule-rate rows of every table, for the rules page. */
export function rateRows() {
  const unit = (stage: string) => (["Conductor", "Insulation", "Taping"].includes(stage) ? "core km/day" : "cable km/day");
  const t = (stage: string, tbl: Table) =>
    tbl.rates.map(([m, c, r]) => ({ stage, machine: m === "*Taping" ? "Taping No-1 / No-2 / No-3" : String(m), item: tbl.classes[String(c)] ?? String(c), rate: Number(r), unit: unit(stage) }));
  return [
    ...t("Conductor", rules.conductor), ...t("Insulation", rules.insulation), ...t("Taping", rules.taping), ...t("Laying", rules.laying),
    ...t("Inner sheath", rules.inner), ...t("Outer sheath", rules.outer),
    { stage: "Armouring", machine: "Armouring No-1 / No-4 / No-6 · Multistrand 6", item: "Wire armouring", rate: rules.armouring.rates.wire, unit: "cable km/day" },
    { stage: "Armouring", machine: "Armouring No-1 / No-4 / No-6 · Multistrand 6", item: "Strip armouring", rate: rules.armouring.rates.strip, unit: "cable km/day" },
  ];
}

/** Machine-choice rows of every table, for the rules page. */
export function choiceRows() {
  const t = (stage: string, tbl: Table) => tbl.choice.map((r) => ({ stage, rule: r.code, item: r.classes.map((c) => tbl.classes[c] ?? c).join(" · "), machines: r.machines.join(" → "), over: r.over?.join(", ") ?? null }));
  return [...t("Conductor", rules.conductor), ...t("Insulation", rules.insulation), ...t("Taping", rules.taping), ...t("Laying", rules.laying), ...t("Inner sheath", rules.inner), ...t("Outer sheath", rules.outer)];
}
