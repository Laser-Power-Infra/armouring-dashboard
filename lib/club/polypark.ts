// Poly Park (Dhulagori) Club & Run rules of 8-Dec-26: prisma/data/polypark_club_and_run_rules_v1.json, codes PCR-….
// Pure functions. A plant follows them when its rulebook holds that ruleset (lib/club/load.ts).
import type { Check, Profile } from "./insight.ts";

/** Settings key of the Poly Park rulebook header, written by scripts/seed-rules.ts. */
export const PP_RULESET = "ruleset:Poly Park Club & Run";
/** Settings key: wire / strip count per armoured cable item, filled by the MD (PCR-I-01..03). */
export const PP_COUNTS = "pp_strip_wire_counts";
/** Lot size limits in km of armouring left (PCR-E-03, PCR-E-04). LT km count inside them (PCR-F-03). */
export const PP_LOT_KM = { wire: 20, strip: 30 };
export const COUNT_MAX = 84;

export type Armour = { kind: "strip" | "wire" | "tape"; aluminium: boolean; /** "4×0.6", "1.6"; null = the BOM names no size */ size: string | null };
export type PpExtra = { series: "L" | "SP" | null; armour: Armour | null; armLeftKm: number; feedMissing: boolean };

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
export function ppExtra(mcNo: string | null, p: Profile): PpExtra {
  const arm = p.stages.ARMOURING;
  const armLeftKm = arm ? r2(Math.max(0, arm.net - arm.done)) : 0;
  // Feed of armouring = what the stage before has made and armouring has not yet taken.
  const prev = p.stages.INNER ?? p.stages.LAYING;
  return {
    series: /^SP/i.test(mcNo ?? "") ? "SP" : /^L/i.test(mcNo ?? "") ? "L" : null,
    armour: parseArmour(p.armour),
    armLeftKm,
    feedMissing: armLeftKm > EPS && (!prev || prev.done - (arm?.done ?? 0) <= EPS),
  };
}

const show = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "not known" : String(v));

/** The Poly Park check table before an order joins a lot. Conductor size is not a lot condition (PCR-D-02). */
export function ppChecks(o: Profile, lot: Profile[], running: boolean): Check[] {
  const x = o.pp!;
  const first = lot.find((p) => p.pp?.armour) ?? lot[0];
  const same = (code: string, label: string, pick: (p: Profile) => string | null): Check => {
    const mine = pick(o);
    const theirs = first ? pick(first) : null;
    return { code, label, ok: mine !== null && (!first || mine === theirs), order: show(mine), lot: first ? show(theirs) : "new lot", blocking: true };
  };
  const a = x.armour;
  const limit = a?.kind === "wire" ? PP_LOT_KM.wire : PP_LOT_KM.strip;
  const total = r2(lot.reduce((s, p) => s + (p.pp?.armLeftKm ?? 0), 0) + x.armLeftKm);
  // shortcut: an order is in one lot only, so an order bigger than the limit is let alone into a new lot and marked "to split"
  // (PCR-E-05: 72 km = 3 lots of about 25 km); give orders a km per lot when the MD wants the parts as separate lots.
  const parts = Math.ceil(x.armLeftKm / limit);
  const alone = !lot.length && parts > 1;
  const cats = new Set([o, ...lot].map((p) => p.category));
  return [
    // Strip and wire, and two sizes, are never together: the whole armour text must match. A size missing from the BOM fails.
    same("PCR-D-01", "Armour size (ERP BOM): one per lot, strip and wire apart", (p) => (p.pp?.armour?.size && p.pp.armour.kind !== "tape" ? armourText(p.pp.armour) : null)),
    { code: "PCR-G-03", label: "Not aluminium armour (those lots are discussed later)", ok: !a?.aluminium, order: a ? (a.aluminium ? "aluminium" : "steel") : "not known", lot: "–", blocking: true },
    same("PCR-D-03", "MC series (L / SP never mixed)", (p) => p.pp?.series ?? null),
    { code: "PCR-D-04", label: "Small and big cable never mixed", ok: !(cats.has("SMALL") && cats.has("BIG")), order: o.category, lot: lot.length ? [...new Set(lot.map((p) => p.category))].join(", ") : "new lot", blocking: true },
    same("PCR-D-05", "Insulation: one kind per lot", (p) => p.insulation),
    {
      code: a?.kind === "wire" ? "PCR-E-03" : "PCR-E-04",
      label: `Lot km to armour (limit ${limit}, ${a?.kind === "wire" ? "wire" : "strip"})`,
      ok: total <= limit || alone,
      order: alone ? `${x.armLeftKm} km: split into ${parts} lots of about ${r2(x.armLeftKm / parts)} km` : `${x.armLeftKm} km`,
      lot: `${total} km with this order`,
      blocking: true,
    },
    {
      code: "PCR-D-06",
      label: "Conductor started, or a running lot makes this conductor size",
      ok: o.conductorStarted || (running && lot.some((p) => p.conductorSize === o.conductorSize)),
      order: o.conductorStarted ? "started" : "not started",
      lot: running ? "running" : "not running",
      blocking: true,
    },
    // A feed-missing order gets a different lot number: it never shares a lot with orders whose feed is there.
    same("PCR-J-01", "Feed for armouring (missing feed = a different lot)", (p) => (p.pp ? (p.pp.feedMissing ? "feed missing" : "feed ready") : null)),
  ];
}

const NO1 = "Armouring No-1";
const NO4 = "Armouring No-4";

/** The armouring machine of one item from its wire / strip count (PCR-H-01, H-02, H-05, H-06). null = no machine takes it. */
export function machineFor(a: Armour, count: number): string | null {
  if (!(count >= 1 && count <= COUNT_MAX) || a.kind === "tape") return null;
  if (a.aluminium) return count <= 18 ? "Armouring 6 (or Multistrand 6)" : count <= 48 ? NO1 : NO4;
  if (a.kind === "strip") return count <= 48 ? NO1 : NO4;
  const mm = Number(a.size);
  if (!a.size || !(mm <= 4)) return null;
  // Anything No-1 can make is not run on No-4: wire up to 2.5 mm and up to 48 wires.
  return mm <= 2.5 && count <= 48 ? NO1 : NO4;
}

/** A lot is never split by machine: when any item needs No-4, the items No-1 could make are clubbed with it on No-4 (PCR-H-03, H-04). */
export const lotMachine = (machines: string[]) => (machines.includes(NO4) ? NO4 : (machines[0] ?? null));
