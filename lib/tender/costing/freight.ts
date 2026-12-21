// Inland freight of a docket's lines, Rs per km (Puja, 16-Dec-26: "update kro", freight was 0 on every domestic costing).
// Rules (project costing instructions §4, rules.ts): freight history only (FREIGHT RATES; never FREIGHT ABNORMAL; over 6 months +5 %; the
// lowest of several), full trucks never part load, freight/km = truck rate / (drums per truck x km per drum). No delivery PIN or an
// ex-works offer: no freight. Nothing is assumed: a line no vehicle fits stays "to be confirmed", with the reason.
// The lines of one docket to one PIN travel together, so they share the trucks: trucks = the drums' truck shares added up, rounded up.
// With the trucks full this is the formula above; a small order carries its empty space.
import type { Db } from "../sql.ts";
import { capacityMap, drumKey, perTruckDrums, round2, tonnes, type CapacityRow } from "../../freight/loadability.ts";
import { freightPerTrip, type FreightRow } from "./rules.ts";

// One loadability rule for costing and dispatch (lib/freight/loadability.ts); re-exported so existing imports keep working.
export { drumKey, tonnes };

export interface FreightLine { id: string; pin: string; qtyKm: number; kmPerDrum: number; drumSize: string; drumType?: string | null; kgPerKm: number }
export interface FreightResult { perKm: number | null; note: string }
export type DrumsPerTruck = CapacityRow;

const inr = (n: number) => Math.round(n).toLocaleString("en-IN");

/** Pure. Lines to one PIN: the vehicle that takes most of them, then the cheapest; lines it cannot take are tried on the others. */
export function planFreight(lines: FreightLine[], rates: FreightRow[], capacity: DrumsPerTruck[], today: string): Map<string, FreightResult> {
  const out = new Map<string, FreightResult>();
  const cap = capacityMap(capacity);
  for (const pin of new Set(lines.map((l) => l.pin))) {
    let left = lines.filter((l) => l.pin === pin);
    const vehicles = [...new Set(rates.filter((r) => !r.abnormal && r.to_pin).map((r) => r.vehicle_type))].filter((v) => v && tonnes(v))
      .map((v) => ({ v, ...freightPerTrip(rates, pin, v, today) }));
    // a rate to the PIN itself goes before a nearer-PIN rate, a 4-5 digit match before a 3 digit one
    const near = (b: string) => (/history/.test(b) ? 6 : /prefix (\d+)/.exec(b)?.[1].length ?? 0);
    const best = Math.max(0, ...vehicles.filter((x) => x.perTrip != null).map((x) => near(x.basis)));
    const usable = vehicles.filter((x) => x.perTrip != null && near(x.basis) === best);
    if (!usable.length) { for (const l of left) out.set(l.id, { perKm: null, note: `freight to be confirmed: no freight history for PIN ${pin} or near it` }); continue; }
    while (left.length) {
      const options = usable.map(({ v, perTrip, basis }) => {
        const taken = left.flatMap((l) => {
          const k = drumKey(l.drumSize, l.drumType), bySize = k ? cap.get(`${k}|${v}`) : undefined;
          if (!bySize) return [];
          // cable weight only; the empty drum's is in no master
          const { perTruck, weightBound } = perTruckDrums(bySize, tonnes(v)!, l.kgPerKm > 0 ? l.kgPerKm * l.kmPerDrum : null);
          const drums = Math.ceil(round2(l.qtyKm / l.kmPerDrum));
          return perTruck > 0 ? [{ l, perTruck, drums, share: drums / perTruck, weightBound }] : [];
        });
        const share = taken.reduce((a, t) => a + t.share, 0), trips = Math.ceil(round2(share));
        return { v, perTrip: perTrip!, basis, taken, share, trips, total: trips * perTrip! };
      }).filter((o) => o.taken.length).sort((a, b) => b.taken.length - a.taken.length || a.total - b.total);
      const o = options[0];
      if (!o) { for (const l of left) out.set(l.id, { perKm: null, note: `freight to be confirmed: no vehicle to PIN ${pin} has a drums-per-truck figure for drum "${l.drumSize}"` }); break; }
      for (const t of o.taken) {
        const perKm = round2((o.total * (t.share / o.share)) / t.l.qtyKm);
        out.set(t.l.id, { perKm, note: `freight/km ${perKm} = ${o.v} Rs ${inr(o.perTrip)} per trip (${o.basis}) x ${o.trips} full truck(s) for the docket, this line's share ${Math.round((t.share / o.share) * 100)}%: `
          + `${t.drums} drum(s) of ${round2(t.l.kmPerDrum)} km, ${t.perTruck} per truck${t.weightBound ? " (by cable weight)" : ""}`
          + (o.share < 0.995 * o.trips ? `; trucks ${Math.round((o.share / o.trips) * 100)}% full` : "") + (t.l.kgPerKm > 0 ? "" : "; cable weight not known: load not checked") });
      }
      left = left.filter((l) => !o.taken.some((t) => t.l.id === l.id));
    }
  }
  return out;
}

export async function readFreightTables(db: Db): Promise<{ rates: FreightRow[]; capacity: DrumsPerTruck[] }> {
  const rates = (await db.query(`SELECT btrim(to_pin) AS to_pin, to_location, btrim(vehicle_type) AS vehicle_type, rate_per_trip::float8 AS rate_per_trip, to_char(rate_date, 'YYYY-MM-DD') AS rate_date, abnormal
      FROM freight_rate WHERE NOT abnormal AND vehicle_type IS NOT NULL AND rate_per_trip > 0`)).rows as FreightRow[];
  const capacity = (await db.query(`SELECT drum_code, vehicle_type, max_drums FROM drums_per_truck`)).rows as DrumsPerTruck[];
  return { rates, capacity };
}
