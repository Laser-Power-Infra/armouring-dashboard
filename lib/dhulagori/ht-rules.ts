// Poly Park (Dhulagarh) HT cable rules, MD (Deepak Goel) 11-Dec-2026: prisma/data/polypark_ht_rules_v1.json.
// Pure functions: for one order and one stage, the machines in order of choice and the rule rate on each. Nothing is
// filled from Kharagpur records or past output (A3): a machine or rate the rules do not give is "to confirm" (I7), and
// the J points of the rules are shown, never applied.
import rules from "../../prisma/data/polypark_ht_rules_v1.json" with { type: "json" };
import { wiresOf } from "../cards/no3/ms11.ts";
import type { Armour } from "../club/polypark.ts";

export const HT_RULES = rules;
export const HT_RULESET = `${rules.ruleset} v${rules.version} (${rules.approvedBy}, ${rules.date})`;

/** The HT stage chain (A5); DOUBLE taping is two processes (F3), TAPING_2 being the polyester tape over process 1. */
export const HT_STAGES = ["CONDUCTOR", "CONDUCTOR_TAPING", "INSULATION", "TAPING", "TAPING_2", "LAYING", "INNER", "ARMOURING", "FINISH"] as const;
export type HtStage = (typeof HT_STAGES)[number];
export const STAGE_LABEL: Record<HtStage, string> = {
  CONDUCTOR: "Conductor", CONDUCTOR_TAPING: "Conductor taping", INSULATION: "Insulation", TAPING: "Taping", TAPING_2: "Taping (polyester)",
  LAYING: "Laying", INNER: "Inner sheath", ARMOURING: "Armouring", FINISH: "Outer sheath",
};
/** A6: these stages count core km; the rest cable km. */
export const CORE_STAGES = new Set<HtStage>(["CONDUCTOR", "CONDUCTOR_TAPING", "INSULATION", "TAPING", "TAPING_2"]);
export const unitOf = (s: HtStage) => (CORE_STAGES.has(s) ? "core km" : "cable km");

/** Codes of a stage that cannot be planned. J… = the MD's own to-confirm points; Q… = a value the rules do not give. */
export const HOLD = {
  J1: "J1", J2: "J2", J3: "J3", J4: "J4", J5: "J5", J7: "J7", J8: "J8",
  noRate: "Q1", noMachine: "Q2", noData: "Q3", giWire: "Q4", count: "Q5",
} as const;
export const HOLD_TEXT: Record<string, string> = {
  ...Object.fromEntries(rules.toConfirm.map(([c, t]) => [c, t])),
  Q1: "Rate to confirm: the rules give no rate, or two different rates, for this item on this machine.",
  Q2: "Machine to confirm: no machine rule covers this item.",
  Q3: "Not in SFG: the item name or BOM does not give what the rule needs.",
  Q4: "Armour wire to confirm: the BOM says STEEL WIRE, not GI wire (H4 sends GI wire armoured cable to Extruder 36).",
  Q5: "Wire / strip count to confirm: the SFG BOM gives no count (C6); none filled on the Strip-Wire Count tab either.",
};

export type Hold = { code: string; text: string };
export type Choice = { machine: string; rate: number | null; why: string };
export type Route = { stage: HtStage; classes: string[]; rule: string; choices: Choice[]; hold: Hold | null };

type Table = { classes: Record<string, string>; choice: { code: string; classes: string[]; machines: string[]; over?: string[] }[]; rates: (string | number)[][]; /** a class whose rate replaces another's on the same machine (D5) */ rateOver?: Record<string, string[]> };

const hold = (code: string, extra?: string): Hold => ({ code, text: extra ? `${HOLD_TEXT[code] ?? code} ${extra}` : (HOLD_TEXT[code] ?? code) });

/**
 * The machines of a set of classes: every choice row whose classes match, less the rows another matching row replaces
 * ("over": 300 sq mm over 37 strands, taping over 19 strands, PP filler over size); a machine must be in every row left.
 */
export function machinesOf(t: Table, classes: string[]) {
  const hit = t.choice.filter((r) => r.classes.some((c) => classes.includes(c)));
  const left = hit.filter((r) => !hit.some((o) => o.over?.includes(r.code)));
  if (!left.length) return null;
  return { codes: left.map((r) => r.code), machines: left[0].machines.filter((m) => left.every((r) => r.machines.includes(m))) };
}

/** The rule rate of a machine for a set of classes: one value, or null when none or two different ones apply. */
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

function route(stage: HtStage, t: Table, classes: string[], rateHold?: (m: string, why: string) => Hold | null): Route {
  const m = machinesOf(t, classes);
  if (!m || !m.machines.length) return { stage, classes, rule: m?.codes.join(" + ") ?? "–", choices: [], hold: hold(HOLD.noMachine, classes.map((c) => t.classes[c] ?? c).join(" · ")) };
  const choices = m.machines.map((machine) => ({ machine, ...rateOf(t, machine, classes) }));
  const first = choices[0];
  return { stage, classes, rule: m.codes.join(" + "), choices, hold: first.rate === null ? (rateHold?.(first.machine, first.why) ?? hold(HOLD.noRate, `${first.machine}: ${first.why}.`)) : null };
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

export type Taping = "COPPER" | "COPPER_WS" | "COPPER_SC" | "DOUBLE" | "SC_ONLY";
/** F2: the taping variety from the taping-stage BOM. null = a mix the rule does not name. */
export function tapingOf(bom: string[]): Taping | null {
  const has = (re: RegExp) => bom.some((b) => re.test(b));
  const copper = has(/COPPER\s*TAPE/i);
  const ws = has(/WATER\s*SWELL/i);
  const sc = bom.some((b) => /SEMI\s*CONDUCT/i.test(b) && !/WATER\s*SWELL/i.test(b));
  const poly = has(/POLYE?STER/i);
  if (copper && ws && poly && !sc) return "DOUBLE";
  if (poly) return null;
  if (copper && ws && !sc) return "COPPER_WS";
  if (copper && sc && !ws) return "COPPER_SC";
  if (copper && !ws && !sc) return "COPPER";
  if (!copper && sc && !ws) return "SC_ONLY";
  return null;
}

/** D2 "BOM shows taping over conductor": a tape line in the conductor-stage BOM. */
export const conductorTaped = (bom: string[]) => bom.some((b) => /TAPE/i.test(b));
/** G2: PP filler in the laying-stage BOM. */
export const ppFiller = (bom: string[]) => bom.some((b) => /\bPP\s*FILLER/i.test(b));
/** H4: GI wire named in the armouring BOM. */
export const giWire = (material: string | null) => /\bG\.?\s?I\.?\b|GALVANI[SZ]/i.test(material ?? "");
/** J8: the insulation compound the BOM names. */
export const compoundOf = (bom: string[]) => (bom.some((b) => /\bCCV\b/i.test(b)) ? "CCV" : bom.some((b) => /SIOPLAS/i.test(b)) ? "Sioplas" : null);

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
  /** Wire / strip count: the SFG BOM gives none (C6); the MD's Strip-Wire Count tab, else null. */
  count: number | null;
};

/** D1 + D2 + D4: an HT cable conductor (cable conductor of the IS 8130 wire count). */
export function conductorClasses(sqmm: number, taped: boolean) {
  const w = wiresOf(sqmm);
  const c: string[] = [];
  if (w === 61) c.push("S61");
  if (w === 37) c.push("S37");
  if (w === 19) c.push(taped ? "S19_TAPED" : "S19_CABLE");
  if (w === 7) c.push(sqmm <= 50 ? "S7_CABLE_LE50" : "S7_CABLE_GT50");
  if (sqmm === 300) c.push("SQ300");
  if (sqmm <= 300) c.push("HT_LE300");
  if (w >= 37) c.push("HT_37_61");
  return { wires: w, classes: c };
}

const conductorRoute = (it: HtItem): Route => {
  if (it.sqmm === null) return { stage: "CONDUCTOR", classes: [], rule: "D1", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") };
  const { classes } = conductorClasses(it.sqmm, conductorTaped(it.bom.CONDUCTOR ?? []));
  // J4: the MST-1 rate of 61-strand HT cable conductor (16 or 12) is the MD's open point.
  return route("CONDUCTOR", rules.conductor, classes, (m, why) => (m === "MST-1" && classes.includes("S61") ? hold(HOLD.J4) : hold(HOLD.noRate, `${m}: ${why}.`)));
};

/** E2 + E4. */
export function insulationClasses(kv: number, sqmm: number) {
  if (kv === 33) return ["KV33", sqmm < 240 ? "KV33_LT240" : sqmm <= 400 ? "KV33_240_400" : "KV33_GT400"];
  if (kv === 11) return ["KV11", sqmm > 400 ? "KV11_GT400" : sqmm === 400 ? "KV11_400" : "KV11_LT400", sqmm > 185 ? "KV11_GT185" : "KV11_LE185"];
  return [];
}
const insulationRoute = (it: HtItem): Route => {
  if (it.kv === null || it.sqmm === null) return { stage: "INSULATION", classes: [], rule: "E2", choices: [], hold: hold(HOLD.noData, "kV or size not in the item name.") };
  const r = route("INSULATION", rules.insulation, insulationClasses(it.kv, it.sqmm));
  if (r.hold) return r;
  // J8: the BOM's compound differs from the line the rule gives first: shown, not applied (the MD decides).
  const comp = compoundOf(it.bom.INSULATION ?? []);
  const line = r.choices[0]?.machine ?? "";
  const lineComp = /CCV/.test(line) ? "CCV" : /Siopla/i.test(line) ? "Sioplas" : null;
  if (comp && lineComp && comp !== lineComp) return { ...r, hold: hold(HOLD.J8, `BOM ${comp}, line ${line}.`) };
  return r;
};

const tapingRoutes = (it: HtItem): Route[] => {
  const v = tapingOf(it.bom.TAPING ?? []);
  if (!v) return [{ stage: "TAPING", classes: [], rule: "F2", choices: [], hold: hold(HOLD.noData, `Taping BOM: ${(it.bom.TAPING ?? []).join(" · ") || "none"}.`) }];
  if (it.kv !== 11 && it.kv !== 33) return [{ stage: "TAPING", classes: [], rule: "F3", choices: [], hold: hold(HOLD.noData, "kV not in the item name.") }];
  const kv = it.kv === 33 ? ["KV33"] : [];
  if (v === "DOUBLE") return [route("TAPING", rules.taping, ["DOUBLE_1", ...kv]), route("TAPING_2", rules.taping, ["DOUBLE_2", ...kv])];
  const cls = v === "COPPER" ? (it.kv === 11 ? ["COPPER_11"] : []) : [v];
  return [route("TAPING", rules.taping, [...cls, ...kv])];
};

const layingRoute = (it: HtItem): Route => {
  if (it.kv === null || it.sqmm === null) return { stage: "LAYING", classes: [], rule: "G2", choices: [], hold: hold(HOLD.noData, "kV or size not in the item name.") };
  const size = it.kv === 11 ? (it.sqmm <= 300 ? "KV11_LE300" : "KV11_GT300") : it.kv === 33 ? (it.sqmm <= 185 ? "KV33_LE185" : "KV33_GT185") : null;
  const classes = [...(size ? [size] : []), ...(ppFiller(it.bom.LAYING ?? []) ? ["PP_FILLER"] : [])];
  // PP filler items run at the DT-4 rate of their voltage and size (G3); 33 kV ≤ 185 has none – J2.
  return route("LAYING", rules.laying, classes, (m, why) => (classes.includes("PP_FILLER") && size === "KV33_LE185" ? hold(HOLD.J2) : hold(HOLD.noRate, `${m}: ${why}.`)));
};

const innerRoute = (it: HtItem): Route =>
  // J1: a pressure inner sheath order cannot be recognised yet, so H2-3 is never applied.
  it.sqmm === null ? { stage: "INNER", classes: [], rule: "H2", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") } : route("INNER", rules.inner, [it.sqmm <= 185 ? "LE185" : "GT185"]);

const outerRoute = (it: HtItem): Route => {
  if (it.sqmm === null) return { stage: "FINISH", classes: [], rule: "H4", choices: [], hold: hold(HOLD.noData, "Size not in the item name.") };
  const a = it.armour;
  const classes = [it.sqmm <= 185 ? "LE185" : "GT185"];
  if (a?.kind === "strip" && it.sqmm > 185) classes.push("GT185_STRIP");
  if (a?.kind === "wire" && !a.aluminium && giWire(it.armourMaterial)) classes.push("GI_WIRE");
  if (a?.kind === "wire" && a.aluminium) classes.push("AL_WIRE");
  const r = route("FINISH", rules.outer, classes, (m, why) => (classes.includes("AL_WIRE") && m === "Extruder 36" ? hold(HOLD.J3) : hold(HOLD.noRate, `${m}: ${why}.`)));
  // H4 sends GI wire armoured cable to Extruder 36 at any size; a BOM that says only STEEL WIRE does not say GI.
  if (a?.kind === "wire" && !a.aluminium && !classes.includes("GI_WIRE")) return { ...r, hold: hold(HOLD.giWire, it.armourMaterial ? `BOM: ${it.armourMaterial}.` : "") };
  return r;
};

/** C1–C4: armouring machines in order of choice for an armour and its wire / strip count. */
export function armouringRoute(a: Armour | null, count: number | null): Route {
  const R = rules.armouring;
  const base = { stage: "ARMOURING" as const, classes: a ? [a.kind] : [] };
  const no = (code: string, extra?: string): Route => ({ ...base, rule: "C1–C3", choices: [], hold: hold(code, extra) });
  if (!a || a.kind === "tape") return no(HOLD.noData, "Armour (wire / strip) not in the armouring BOM.");
  if (count === null) return no(HOLD.count);
  const rate = a.kind === "wire" ? R.rates.wire : R.rates.strip;
  const ch = (rule: string, ms: string[]): Route => ({ ...base, rule, choices: ms.map((machine) => ({ machine, rate, why: `${a.kind} armouring (C4)` })), hold: null });
  if (count > R.no4MaxCount) return no(HOLD.noMachine, `${count} wires / strips: above ${R.no4MaxCount}.`);
  if (a.aluminium) return count <= R.aluminiumSmallMax ? ch("C3", ["Armouring 6", "Multistrand 6"]) : count <= R.no1MaxCount ? ch("C3", ["Armouring No-1"]) : ch("C3", ["Armouring No-4"]);
  if (a.kind === "strip") return count <= R.no1MaxCount ? ch("C1", ["Armouring No-1"]) : ch("C2", ["Armouring No-4"]);
  const mm = Number(a.size);
  if (!a.size || !Number.isFinite(mm)) return no(HOLD.noData, "Wire size not in the armouring BOM.");
  if (mm > R.no4MaxWireMm) return no(HOLD.noMachine, `${mm} mm wire: above ${R.no4MaxWireMm} mm.`);
  // What No-1 can run is not put on No-4 (C2).
  return mm <= R.no1MaxWireMm && count <= R.no1MaxCount ? ch("C1", ["Armouring No-1"]) : ch("C2", ["Armouring No-4"]);
}

/** Every stage's route for an order, for the stages it has (A5: conductor taping only if the BOM has it, laying 3 core only). */
export function htRoutes(it: HtItem, stages: Set<HtStage>): Route[] {
  const out: Route[] = [];
  if (stages.has("CONDUCTOR")) out.push(conductorRoute(it));
  if (stages.has("CONDUCTOR_TAPING")) out.push(route("CONDUCTOR_TAPING", rules.taping, ["CONDUCTOR_TAPING"]));
  if (stages.has("INSULATION")) out.push(insulationRoute(it));
  if (stages.has("TAPING")) out.push(...tapingRoutes(it));
  if (stages.has("LAYING") && it.cores === 3) out.push(layingRoute(it));
  if (stages.has("INNER")) out.push(innerRoute(it));
  if (stages.has("ARMOURING")) out.push(armouringRoute(it.armour, it.count));
  if (stages.has("FINISH")) out.push(outerRoute(it));
  return out;
}

/** Rule-rate rows of one table, for the rules page. */
export function rateRows() {
  const unit = (stage: string) => (["Conductor", "Insulation", "Taping"].includes(stage) ? "core km/day" : "cable km/day");
  const t = (stage: string, tbl: Table) =>
    tbl.rates.map(([m, c, r]) => ({ stage, machine: m === "*Taping" ? "Taping No-1 / No-2 / No-3" : String(m), item: tbl.classes[String(c)] ?? String(c), rate: Number(r), unit: unit(stage) }));
  return [
    ...t("Conductor", rules.conductor), ...t("Insulation", rules.insulation), ...t("Taping", rules.taping), ...t("Laying", rules.laying),
    ...t("Inner sheath", rules.inner), ...t("Outer sheath", rules.outer),
    { stage: "Armouring", machine: "Armouring No-1 / No-4 / 6 · Multistrand 6", item: "Wire armouring", rate: rules.armouring.rates.wire, unit: "cable km/day" },
    { stage: "Armouring", machine: "Armouring No-1 / No-4 / 6 · Multistrand 6", item: "Strip armouring", rate: rules.armouring.rates.strip, unit: "cable km/day" },
  ];
}

/** Machine-choice rows of every table, for the rules page. */
export function choiceRows() {
  const t = (stage: string, tbl: Table) => tbl.choice.map((r) => ({ stage, rule: r.code, item: r.classes.map((c) => tbl.classes[c] ?? c).join(" · "), machines: r.machines.join(" → "), over: r.over?.join(", ") ?? null }));
  return [...t("Conductor", rules.conductor), ...t("Insulation", rules.insulation), ...t("Taping", rules.taping), ...t("Laying", rules.laying), ...t("Inner sheath", rules.inner), ...t("Outer sheath", rules.outer)];
}
