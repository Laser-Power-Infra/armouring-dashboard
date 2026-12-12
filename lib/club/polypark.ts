// Poly Park (Dhulagori) Club & Run rules of 8-Dec-26: prisma/data/polypark_club_and_run_rules_v1.json, codes PCR-….
// Pure functions. A plant follows them when its rulebook holds that ruleset (lib/club/load.ts).
import type { Check, Profile } from "./insight.ts";

/** Settings key of the Poly Park rulebook header, written by scripts/seed-rules.ts. */
export const PP_RULESET = "ruleset:Poly Park Club & Run";
/** Settings key: wire / strip count per armoured cable item, filled by the MD (PCR-I-01..03). */
export const PP_COUNTS = "pp_strip_wire_counts";
/** Item names are matched without regard to spacing or case ("AL/ARM WIRE" = "AL/ARM  WIRE"). */
export const countKey = (cable: string | null | undefined) => (cable ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** The wire / strip count of a cable item (B5), or null. */
export function countOf(counts: Record<string, number>, cable: string | null | undefined): number | null {
  if (!cable) return null;
  if (counts[cable] !== undefined) return counts[cable];
  const k = countKey(cable);
  for (const [c, n] of Object.entries(counts)) if (countKey(c) === k) return n;
  return null;
}
/** Lot size limits in km of armouring left (PCR-E-03, PCR-E-04). LT km count inside them (PCR-F-03). */
export const PP_LOT_KM = { wire: 20, strip: 30 };
export const COUNT_MAX = 84;

export type Armour = { kind: "strip" | "wire" | "tape"; aluminium: boolean; /** "4×0.6", "1.6"; null = the BOM names no size */ size: string | null };
export type PpExtra = { series: "L" | "SP" | null; armour: Armour | null; armLeftKm: number; feedMissing: boolean; /** Armouring machine from the wire / strip count (C1–C3); null = count not filled */ machine: string | null };

/** "STEEL STRIP 4*0.60 MM (N)" -> steel strip 4×0.6. The grade in brackets is not part of the size. */
export function parseArmour(material: string | null): Armour | null {
  const s = (material ?? "").toUpperCase();
  const kind = /STRIP/.test(s) ? "strip" : /WIRE/.test(s) ? "wire" : /TAPE/.test(s) ? "tape" : null;
  if (!kind) return null;
  const m = /(\d+(?:\.\d+)?)(?:\s*[*X]\s*(\d+(?:\.\d+)?))?\s*MM/.exec(s);
  return { kind, aluminium: /ALUMIN/.test(s), size: m ? [m[1], m[2]].filter(Boolean).map(Number).join("×") : null };
}
export const armourText = (a: Armour | null) => (a ? `${a.aluminium ? "aluminium" : "steel"} ${a.kind} ${a.size ?? "(size not in BOM)"}` : null);

const EPS = 1e-6;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the Poly Park checks need beyond the shared profile. */
export function ppExtra(mcNo: string | null, p: Profile, count: number | null = null): PpExtra {
  const arm = p.stages.ARMOURING;
  const armLeftKm = arm ? r2(Math.max(0, arm.net - arm.done)) : 0;
  // Feed of armouring = what the stage before has made and armouring has not yet taken.
  const prev = p.stages.INNER ?? p.stages.LAYING;
  const armour = parseArmour(p.armour);
  return {
    series: /^SP/i.test(mcNo ?? "") ? "SP" : /^L/i.test(mcNo ?? "") ? "L" : null,
    armour,
    armLeftKm,
    feedMissing: armLeftKm > EPS && (!prev || prev.done - (arm?.done ?? 0) <= EPS),
    machine: armour && count ? machineFor(armour, count) : null,
  };
}

const show = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "not known" : String(v));

/** MD rules of 12-Dec-26 (B2): 10 to 20 percent over the lot limit is allowed and is no reason to split a lot. */
export const PP_LOT_TOLERANCE = 0.2;

/**
 * The Poly Park check table before an order joins a lot, by the MD's rules of 12-Dec-26 (section B). Lots are made on
 * armour size and armouring machine only (B1): kV, XLPE / PVC and LT / HT are no lot condition, so the 8-Dec-26 checks
 * on MC series, small / big cable, insulation, conductor started and feed are not made. Aluminium armour has its
 * machines (B4); its size and count come from the IS standard (B6), whose tables are not in the app yet.
 */
export function ppChecks(o: Profile, lot: Profile[]): Check[] {
  const x = o.pp!;
  const first = lot.find((p) => p.pp?.armour) ?? lot[0];
  const same = (code: string, label: string, pick: (p: Profile) => string | null): Check => {
    const mine = pick(o);
    const theirs = first ? pick(first) : null;
    return { code, label, ok: mine !== null && (!first || mine === theirs), order: show(mine), lot: first ? show(theirs) : "new lot", blocking: true };
  };
  const a = x.armour;
  const limit = a?.kind === "wire" ? PP_LOT_KM.wire : PP_LOT_KM.strip;
  const max = r2(limit * (1 + PP_LOT_TOLERANCE));
  const total = r2(lot.reduce((s, p) => s + (p.pp?.armLeftKm ?? 0), 0) + x.armLeftKm);
  // shortcut: an order is in one lot only, so an order bigger than the limit with its tolerance is let alone into a new
  // lot and marked "to split" into parts of about the limit (B9: order 1037, 72 km → lots of about 25 km).
  const parts = Math.ceil(x.armLeftKm / limit);
  const alone = !lot.length && x.armLeftKm > max + EPS;
  const machine = same("B1 machine", "Armouring machine: one per lot (B1, B3, B4)", (p) => p.pp?.machine ?? null);
  const size = same("B1", "Armour size (ERP BOM): one per lot, strip and wire apart", (p) => (p.pp?.armour?.size && p.pp.armour.kind !== "tape" ? armourText(p.pp.armour) : null));
  return [
    // Strip and wire, and two sizes, are never together: the whole armour text must match. A size missing from the BOM fails;
    // aluminium armour gets its size from the IS standard (B6): IS construction tables not in the app yet.
    a?.aluminium && !a.size ? { ...size, order: `${armourText(a)} – size from the IS standard (B6), IS tables not in the app yet` } : size,
    {
      code: "B2",
      label: `Lot km to armour (limit ${limit} km ${a?.kind === "wire" ? "wire" : "strip"}, up to ${max} km with the tolerance)`,
      ok: total <= max + EPS || alone,
      order: alone ? `${x.armLeftKm} km: split into ${parts} lots of about ${r2(x.armLeftKm / parts)} km` : `${x.armLeftKm} km`,
      lot: `${total} km with this order`,
      blocking: true,
    },
    // The machine is known once the MD has filled the wire / strip count (Strip-Wire Count tab); until then it is shown, not stopped.
    x.machine && (!first || first.pp?.machine) ? machine : { ...machine, ok: true, blocking: false, order: x.machine ?? "count not filled" },
  ];
}

const NO1 = "Armouring No-1";
const NO4 = "Armouring No-4";

/** The armouring machine of one item from its wire / strip count (PCR-H-01, H-02, H-05, H-06). null = no machine takes it. */
export function machineFor(a: Armour, count: number): string | null {
  if (!(count >= 1 && count <= COUNT_MAX) || a.kind === "tape") return null;
  if (a.aluminium) return count <= 18 ? "Armouring No-6 (or Multistrand 6)" : count <= 48 ? NO1 : NO4;
  if (a.kind === "strip") return count <= 48 ? NO1 : NO4;
  const mm = Number(a.size);
  if (!a.size || !(mm <= 4)) return null;
  // Anything No-1 can make is not run on No-4: wire up to 2.5 mm and up to 48 wires.
  return mm <= 2.5 && count <= 48 ? NO1 : NO4;
}

/** B1 (MD 12-Dec-26, replaces PCR-H-03 / H-04): lots are made on armour size and armouring machine, so a lot has one machine; two = null. */
export const lotMachine = (machines: string[]) => (new Set(machines).size === 1 ? machines[0] : null);
