// Truck loadability of dispatch loads (Puja, 21-Dec-26): how many trucks a DI's drums need. Pure, no database: the costing
// (lib/tender/costing/freight.ts) and the Logistics > Ready to ship page use these same rules.
//   drums per truck = the lower of the space limit (DRUMS PER TRUCK MASTER, by drum size and truck type) and the weight limit
//   (truck tonnes / gross weight of one drum). Trucks = the drums' truck shares added up, rounded up: a truck is never part-loaded
//   on paper but its empty space is shown (last-truck fill).
//   DIs going to the same place share trucks, whatever the party (Puja, 21-Dec-26). Place unknown = pooled with the lines of its own DI only, flagged.
//   Weights are never guessed: production weight of the drums, else the actual BOM; nothing else. No weight = space limit only, flagged.
//   Dala length and the truck count asked for are advice only: the transporter's own offer (trucks allotted) decides, and is shown beside ours.

/** The heaviest trailer load in DRUMS PER TRUCK MASTER (LOAD_AT_MAX_T: 33.0 to 33.5 t on the big steel drums). */
export const TRAILER_T = 33;
/** What a vehicle carries, in tonnes. Only vehicles whose load is known: a bare "TRUCK", a container or a courier is not used. */
export const tonnes = (vehicle: string) => (vehicle === "TRAILER" ? TRAILER_T : Number(/^TRUCK-(\d+(?:\.\d+)?)MT$/.exec(vehicle)?.[1] ?? 0) || null);

/** One drum size, however the two sheets write it: "DRUM - 36 X 14 X 23 X 2" = "36 X 14 X 23 X 2"; RDSO / LOMBU / MM make no difference. */
export function drumKey(size: string, type?: string | null): string | null {
  const dims = size.replace(/\*/g, "X").match(/\d+(?:\.\d+)?(?:\s*X\s*\d+(?:\.\d+)?){2,3}/i)?.[0].split(/x/i).map((x) => Number(x));
  if (!dims) return null;
  // steel drums are in mm, wooden ones in inches: the first figure tells them apart, whatever the sheet's type column says
  const steel = dims[0] > 200;
  return `${steel ? "S" : type && /steel/i.test(type) ? "S?" : "W"}${dims.slice(0, steel ? 3 : 4).join("x")}`;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CapacityRow { drum_code: string; vehicle_type: string; max_drums: number }
/** "drumKey|vehicle" -> most drums of that size the vehicle takes (DRUMS PER TRUCK MASTER). */
export function capacityMap(capacity: CapacityRow[]): Map<string, number> {
  const cap = new Map<string, number>();
  for (const c of capacity) {
    const [type, ...size] = c.drum_code.split("|"), k = drumKey(size.join("|"), type);
    if (k) cap.set(`${k}|${c.vehicle_type}`, Math.max(cap.get(`${k}|${c.vehicle_type}`) ?? 0, c.max_drums));
  }
  return cap;
}

/** Drums one truck takes: the lower of the space limit and the weight limit. No weight = the space limit alone (`weightKnown` false). */
export function perTruckDrums(spaceMax: number, vehicleTonnes: number, grossKgPerDrum: number | null): { perTruck: number; weightBound: boolean; weightKnown: boolean } {
  const byWeight = grossKgPerDrum && grossKgPerDrum > 0 ? Math.floor((vehicleTonnes * 1000) / grossKgPerDrum) : Infinity;
  return { perTruck: Math.min(spaceMax, byWeight), weightBound: byWeight < spaceMax, weightKnown: byWeight !== Infinity };
}

// ---------------------------------------------------------------------------------------------------------------- DI loads
export type WeightSource = "production" | "bom";
export const WEIGHT_SOURCE_TEXT: Record<WeightSource, string> = { production: "production weight", bom: "actual BOM" };

export interface LoadLine {
  id: string;
  diNo: string;
  /** Pool key: the delivery place, already normalised. Null = not known, so the line is pooled with the other lines of its own DI only. */
  place: string | null;
  /** Whole drums on the line. Null = could not be worked out. */
  drums: number | null;
  drumSize: string | null;
  drumType?: string | null;
  /** Cable and empty-drum weight of ONE drum in kg, with where the cable weight came from. Null = not available (never guessed). */
  cableKgPerDrum: number | null;
  tareKgPerDrum: number | null;
  weightSource: WeightSource | null;
  /** The truck type the requisition asked for, when there is one. */
  requestedType?: string | null;
}

export interface VehicleFit { vehicle: string; tonnes: number; perTruck: number; weightBound: boolean }

export type LoadFlag =
  | "NO DRUMS" | "NO DRUM SIZE" | "NO CAPACITY FIGURE" | "NO WEIGHT" | "CABLE WEIGHT ONLY" | "PLACE UNKNOWN";

export interface LineResult {
  id: string;
  drums: number | null;
  /** Gross weight of one drum, kg; null when no weight is available. */
  grossKgPerDrum: number | null;
  grossT: number | null;
  weightSource: WeightSource | null;
  tareKnown: boolean;
  /** Every vehicle with a drums-per-truck figure for this drum size, best first for this line alone. */
  fits: VehicleFit[];
  /** Trucks this line needs on its own, on its best vehicle; null = not computable. */
  trucksAlone: number | null;
  aloneVehicle: string | null;
  poolIndex: number;
  flags: LoadFlag[];
}

export interface PoolPlan {
  place: string | null;
  lineIds: string[];
  diNos: string[];
  /** The vehicle all the pool's lines go on; null = no vehicle takes every line, or nothing computable. */
  vehicle: string | null;
  /** Trucks of the pool, rounded up; the unrounded sum is `share`. */
  trucks: number | null;
  share: number | null;
  /** How full the pool's trucks are on average, %. */
  fillPct: number | null;
  /** How full the last truck is, %. */
  lastTruckPct: number | null;
  grossT: number;
  /** Lines the plan could not include (no drums, size or capacity figure). Their trucks are missing from `trucks`. */
  left: string[];
  /** Per line: its drums, drums per truck on the pool's vehicle, and its truck share. */
  parts: Map<string, { drums: number; perTruck: number; share: number; weightBound: boolean }>;
}

export interface Loadability { lines: Map<string, LineResult>; pools: PoolPlan[] }

/** Vehicles that take this drum size, from the capacity master, with the drums a truck carries at this gross weight. */
export function fitsFor(drumSize: string | null, drumType: string | null | undefined, grossKg: number | null, cap: Map<string, number>): VehicleFit[] {
  const k = drumSize ? drumKey(drumSize, drumType) : null;
  if (!k) return [];
  const out: VehicleFit[] = [];
  for (const [key, max] of cap) {
    const [dk, vehicle] = key.split("|");
    const t = dk === k ? tonnes(vehicle) : null;
    if (!t) continue;
    const { perTruck, weightBound } = perTruckDrums(max, t, grossKg);
    if (perTruck > 0) out.push({ vehicle, tonnes: t, perTruck, weightBound });
  }
  return out;
}

/**
 * Pure. Lines to the same place share trucks; each pool goes on the one vehicle that needs fewest trucks (the smaller on a tie), or on
 * the vehicle the requisition asked for when it takes every line. A line with no place is pooled with the lines of its own DI.
 */
export function planLoadability(lines: LoadLine[], capacity: CapacityRow[]): Loadability {
  const cap = capacityMap(capacity);
  const results = new Map<string, LineResult>();
  const groups = new Map<string, LoadLine[]>();
  // one DI is one consignment to one destination: with no place known, its own lines still share trucks (Puja, 21-Dec-26)
  const poolKey = (l: LoadLine) => l.place ?? `\u0000${l.diNo}`;
  for (const l of lines) groups.set(poolKey(l), [...(groups.get(poolKey(l)) ?? []), l]);

  const pools: PoolPlan[] = [];
  for (const group of groups.values()) {
    const poolIndex = pools.length;
    const placed: { l: LoadLine; gross: number | null; fits: VehicleFit[]; drums: number }[] = [];
    const left: string[] = [];
    for (const l of group) {
      const tareKnown = l.tareKgPerDrum != null;
      const gross = l.cableKgPerDrum != null && l.cableKgPerDrum > 0 ? l.cableKgPerDrum + (l.tareKgPerDrum ?? 0) : null;
      const fits = fitsFor(l.drumSize, l.drumType, gross, cap).sort((a, b) => a.tonnes - b.tonnes);
      const flags: LoadFlag[] = [];
      if (!l.drums || l.drums <= 0) flags.push("NO DRUMS");
      if (!l.drumSize || !drumKey(l.drumSize, l.drumType)) flags.push("NO DRUM SIZE");
      else if (!fits.length) flags.push("NO CAPACITY FIGURE");
      if (gross == null) flags.push("NO WEIGHT");
      else if (!tareKnown) flags.push("CABLE WEIGHT ONLY");
      if (l.place == null) flags.push("PLACE UNKNOWN");
      const drums = l.drums && l.drums > 0 ? l.drums : 0;
      let alone: { vehicle: string; trucks: number } | null = null;
      for (const f of fits) {
        const trucks = Math.ceil(round2(drums / f.perTruck));
        if (drums && (!alone || trucks < alone.trucks)) alone = { vehicle: f.vehicle, trucks };
      }
      results.set(l.id, {
        id: l.id, drums: l.drums && l.drums > 0 ? l.drums : null, grossKgPerDrum: gross, grossT: gross != null && drums ? round2((gross * drums) / 1000) : null,
        weightSource: l.weightSource, tareKnown, fits, trucksAlone: alone?.trucks ?? null, aloneVehicle: alone?.vehicle ?? null, poolIndex, flags,
      });
      if (drums && fits.length) placed.push({ l, gross, fits, drums });
      else left.push(l.id);
    }

    // the vehicles that take every placed line; the requisition's own type first when it is one of them
    const common = [...new Set(placed.flatMap((p) => p.fits.map((f) => f.vehicle)))].filter((v) => placed.every((p) => p.fits.some((f) => f.vehicle === v)));
    const options = common.map((vehicle) => {
      const parts = placed.map((p) => {
        const f = p.fits.find((x) => x.vehicle === vehicle)!;
        return { id: p.l.id, drums: p.drums, perTruck: f.perTruck, weightBound: f.weightBound, share: p.drums / f.perTruck, t: f.tonnes };
      });
      const share = parts.reduce((a, x) => a + x.share, 0);
      return { vehicle, parts, share, trucks: Math.ceil(round2(share)), t: parts[0]?.t ?? 0 };
    }).sort((a, b) => a.trucks - b.trucks || a.t - b.t);
    const asked = placed.map((p) => p.l.requestedType).find((t) => t && options.some((o) => o.vehicle === t));
    const pick = (asked && options.find((o) => o.vehicle === asked)) || options[0] || null;
    const grossT = round2(placed.reduce((a, p) => a + ((p.gross ?? 0) * p.drums) / 1000, 0));
    pools.push({
      place: group[0].place, lineIds: group.map((l) => l.id), diNos: [...new Set(group.map((l) => l.diNo))].sort(),
      vehicle: pick?.vehicle ?? null, trucks: pick ? pick.trucks : null, share: pick ? round2(pick.share) : null,
      fillPct: pick ? Math.round((pick.share / pick.trucks) * 100) : null,
      lastTruckPct: pick ? Math.round((pick.share - Math.floor(pick.share - 1e-9)) * 100) || 100 : null,
      grossT, left,
      parts: new Map((pick?.parts ?? []).map((x) => [x.id, { drums: x.drums, perTruck: x.perTruck, share: round2(x.share), weightBound: x.weightBound }])),
    });
  }
  return { lines: results, pools };
}

export type BookingFlag = "UNDER-BOOKED" | "OVER-BOOKED";
/** Trucks asked for in the requisition(s) against trucks needed. Advice only: the transporter's offer (allotted) is what runs. Null = nothing to compare. */
export function bookingFlag(needed: number | null, booked: number | null): BookingFlag | null {
  if (needed == null || booked == null || booked <= 0) return null;
  return booked < needed ? "UNDER-BOOKED" : booked > needed ? "OVER-BOOKED" : null;
}

const km = (n: number) => String(round2(n));
/** One line's workings in words, for the Ready to ship table: how the drums, weight and trucks were reached. */
export function explain(line: LoadLine, r: LineResult, pool: PoolPlan, extra: { drumsNote?: string; weightNote?: string } = {}): string {
  const out: string[] = [];
  out.push(r.drums ? `${r.drums} drum(s)${extra.drumsNote ? ` (${extra.drumsNote})` : ""}` : `drums not known${extra.drumsNote ? ` (${extra.drumsNote})` : ""}`);
  if (r.grossKgPerDrum != null) {
    out.push(`${Math.round(r.grossKgPerDrum)} kg a drum ${r.tareKnown ? "gross" : "cable only"}${r.weightSource ? ` from ${WEIGHT_SOURCE_TEXT[r.weightSource]}` : ""}${extra.weightNote ? ` (${extra.weightNote})` : ""}`);
  } else out.push(`weight not available${extra.weightNote ? ` (${extra.weightNote})` : ""}: space limit only`);
  const part = pool.parts.get(line.id);
  if (part && pool.vehicle) out.push(`${pool.vehicle}: ${part.perTruck} drums a truck${part.weightBound ? " (by weight)" : " (by space)"}, this line ${km(part.share)} truck(s)`);
  if (r.trucksAlone != null) out.push(`alone ${r.trucksAlone} x ${r.aloneVehicle}`);
  if (pool.trucks != null) {
    const shared = pool.diNos.length > 1 ? ` with ${pool.diNos.filter((d) => d !== line.diNo).join(", ")}` : "";
    out.push(`pool${pool.place ? ` to ${pool.place}` : ""}${shared}: ${km(pool.share ?? 0)} -> ${pool.trucks} truck(s), ${pool.fillPct}% full`);
  }
  if (pool.left.length) out.push(`${pool.left.length} line(s) of the pool not counted (no drums, size or capacity figure)`);
  return out.join("; ");
}
