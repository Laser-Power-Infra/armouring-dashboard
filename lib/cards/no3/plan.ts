// Production Card No. 3 planner (MD 09-Dec-26): a line-for-line port of plan.py in KGP_Card_No3_Reference_Logic.zip
// (docs/), described in words in its PLANNER_LOGIC.md. Where the words and plan.py differ, plan.py wins, so this file
// follows plan.py step by step, in the same order, with the same limits. Same input + same planner = same card:
// tests/cards/no3-plan.test.ts runs it on the Card No. 3 input (data.py) and checks every line against plan.py's output.
import type { No3Input, LtOrder, HtOrder, AcsrOrder } from "./input.ts";
import { dt9Rate, ms11Configs, ms11Mode, shapeOf, tapedOf, wiresIsMin, wiresOf } from "./ms11.ts";

const EPS = 1e-6;
const H = 120;

/** Python's sum() of floats (3.12+): Neumaier-compensated, so totals agree with plan.py to the last bit. */
export function psum(xs: Iterable<number>): number {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += s - t + x;
    else c += x - t + s;
    s = t;
  }
  return c && Number.isFinite(c) ? s + c : s;
}
/** Python's tuple ordering for sort keys: numbers by value, text by code point. */
function cmp(a: (number | string)[], b: (number | string)[]) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}
const by = <T>(key: (x: T) => (number | string)[]) => (x: T, y: T) => cmp(key(x), key(y));
/** min() with a key: the first smallest, as Python. */
function minBy<T>(xs: T[], key: (x: T) => (number | string)[]): T {
  let best = xs[0];
  for (const x of xs.slice(1)) if (cmp(key(x), key(best)) < 0) best = x;
  return best;
}
const sizeNo = (sz: string) => parseInt(sz.split(/\s+/)[0], 10);

class Fifo {
  q: [number, string | null][] = [];
  pend = 0;
  w() {
    return this.tot() + this.pend;
  }
  add(qty: number, src: string | null) {
    if (qty > EPS) this.q.push([qty, src]);
  }
  tot() {
    return psum(this.q.map((x) => x[0]));
  }
  take(qty: number): string | null {
    let src: string | null = null;
    while (qty > EPS && this.q.length) {
      const a = Math.min(qty, this.q[0][0]);
      this.q[0][0] -= a;
      qty -= a;
      src = this.q[0][1];
      if (this.q[0][0] <= EPS) this.q.shift();
    }
    return src;
  }
}

/** One planned line, as plan.py's ROWS. */
export type No3Row = {
  d: number; machine: string; k: string; po: string; mc: string; pc: string; job: string; core: string; lot: string;
  qty: number; unit: string; mat: Record<string, number>; feed: string; extra: string;
};
export type XDay = { used: number; kg: number; why: Set<string> };
export type XCheck = { days: number; full: number; feed: number; limit: number; other: number; kg: number };
export type No3Plan = {
  rows: No3Row[];
  /** Last day with a job (days after day 0). */
  last: number;
  /** Balance not planned in the 120 days. */
  left: Record<string, number>;
  /** Lot run order check (MD rule 03-Dec-26): [machine, stage, day, order · lot, earlier order · lot]. */
  lotBreaks: [string, string, string, string, string][];
  /** Extruder capacity check (MD rule 03-Dec-26), per machine; xday per machine and day. */
  xchk: Record<string, XCheck>;
  xday: Map<string, XDay>;
  /** MD 10-Dec-26 (md.dec10 only): MS-11 jobs, the highest 37-wire need a day and the MS-11 mode it gives. */
  ms11?: { jobs: Ms11Job[]; need37: number; mode: string };
};
export type Ms11Job = {
  order: string; cable: string; conductor: string; qty: number; from: string; to: string; sfgName: string;
  shape: string; taped: boolean; wiresMin: number; wires: number; config: string;
};

// MD 03-Dec-26: extruder rate = MD compound capacity (t/day) / ERP BOM kg per km. Never ERP history.
export const XCAP: Record<string, Record<string, number>> = {
  "Extruder 51": { XLPE: 3.5, PVC: 5.75 }, "Extruder 22": { XLPE: 3.5, PVC: 5.5 },
  "Extruder 35": { XLPE: 2.5, PVC: 3.5 }, "Extruder 52": { HDPE: 5.5, PVC: 7.0 },
};

type Part = {
  t: string; sz: string; r: number; cn?: string; C: number; C0: number; I: number; I0: number; cm: string | undefined;
  bomC: string | null; bomI: string | null; cs: Fifo; ins: Fifo; oc: Fifo; O: number; bomO: string | null | undefined;
};
type Ord = LtOrder & { gr: boolean; run: number; P: Part[]; core7: Fifo; laid: Fifo; inn: Fifo; armd: Fifo; osh?: string };
type Ht = HtOrder & { run: number; cs: Fifo };
type Ac = AcsrOrder & { made?: number; drums?: number };

export function planNo3(input: No3Input, d0: string): No3Plan {
  const { bom: BOM, lotRun: LOTRUN, md } = input;
  const D0 = new Date(`${d0}T00:00:00Z`);
  const ds = (d: number) => {
    const t = new Date(D0.getTime() + d * 86_400_000);
    return `${String(t.getUTCDate()).padStart(2, "0")} ${t.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
  };
  const bomOf = (b: string | null | undefined) => (b ? (BOM[b] ?? []) : []);
  const mats = (b: string | null | undefined, qty: number) => {
    const out: Record<string, number> = {};
    for (const [m, kg] of bomOf(b)) out[m] = (out[m] ?? 0) + kg * qty;
    return out;
  };
  const xcomp = (b: string | null | undefined): [string, number] => {
    const ms = bomOf(b).filter(([m]) => ["XLPE", "catalyst", "PVC", "HDPE"].some((w) => m.includes(w)));
    const c = ms.some(([m]) => m.includes("HDPE")) ? "HDPE" : ms.some(([m]) => m.includes("PVC")) ? "PVC" : "XLPE";
    return [c, psum(ms.map(([, k]) => k))];
  };
  const xrate = (mach: string, b: string | null | undefined) => {
    const [c, kg] = xcomp(b);
    const t = XCAP[mach]?.[c];
    if (t === undefined || !(kg > 0)) throw new Error(`${mach}: no ${c} capacity or no compound kg per km in BOM ${b ?? "(none)"}`);
    return (t * 1000.0) / kg;
  };
  const XDAY = new Map<string, XDay>();
  const xget = (mach: string, d: number) => {
    const key = `${mach}|${d}`;
    let x = XDAY.get(key);
    if (!x) XDAY.set(key, (x = { used: 0, kg: 0, why: new Set() }));
    return x;
  };
  const xuse = (mach: string, d: number, q: number, rate: number, b: string | null | undefined) => {
    const x = xget(mach, d);
    x.used += q / rate;
    x.kg += q * xcomp(b)[1];
  };
  const xwhy = (mach: string, d: number, why: string) => void xget(mach, d).why.add(why);

  const ROWS: No3Row[] = [];
  const rec = (d: number, machine: string, o: { k: string; po: string; mc: string; party: string; cable: string; lot: string }, job: string, core: string, qty: number, unit: string, b: string | null | undefined, feed: string, extra = "") => {
    if (o.party === md.prioParty && !extra) extra = md.prioLabel;
    if (o.lot in md.prioLots && !extra) extra = md.prioLotLabel;
    ROWS.push({ d, machine, k: o.k, po: o.po, mc: o.mc, pc: `${o.party} · ${o.cable}`, job, core, lot: o.lot, qty, unit, mat: mats(b, qty), feed, extra });
  };
  const s = (x: string | null) => (x === null ? "None" : x);
  // MD 10-Dec-26: conductor job label from IS 8130 wires and the SFG conductor name (shape, taping)
  const condJob = (sz: string, cn: string | undefined) => `Conductor · ${wiresOf(sizeNo(sz))}-wire · ${shapeOf(cn) ?? "shape to confirm"}${tapedOf(cn) ? " · taped" : ""}`;
  let need37 = 0;

  // ---------------- state ----------------
  const O: Record<string, Ord> = {};
  for (const src of input.lt) {
    const o0 = structuredClone(src);
    const gr = o0.party === md.prioParty;
    const o: Ord = { ...o0, gr, run: gr ? 0 : (md.prioLots[o0.lot] ?? LOTRUN[o0.lot]), P: [], core7: new Fifo(), laid: new Fifo(), inn: new Fifo(), armd: new Fifo() };
    if (o.run === undefined) throw new Error(`${o.po}: lot ${o.lot} has no run order`);
    for (const [t, sz, r, bc, bi, bC, bI, cn] of o0.parts) {
      const p: Part = {
        t, sz, r, cn, C: bc, C0: bc, I: bi, I0: bi, cm: (o0.pcond ?? {})[t] ?? o0.cond, bomC: bC, bomI: bI,
        cs: new Fifo(), ins: new Fifo(), oc: new Fifo(), O: o0.oc ? o0.L * r : 0, bomO: (o0.oc ?? {})[t],
      };
      p.cs.add(Math.max(0, bi - bc), "In stock");
      p.ins.add(Math.max(0, o0.L * r - bi), "In stock");
      o.P.push(p);
    }
    o.laid.add(Math.max(0, o.N - o.L), "In stock");
    o.inn.add(Math.max(0, o.A - o.N), "In stock");
    o.armd.add(Math.max(0, o.F - o.A), "In stock");
    O[o.k] = o;
  }
  const LTO = Object.values(O).sort(by((o) => [o.run, o.k]));
  const HTO: Ht[] = input.ht.map((h0) => {
    const h: Ht = { ...structuredClone(h0), run: LOTRUN[h0.lot], cs: new Fifo() };
    h.cs.add(Math.max(0, h.I - h.C), "In stock");
    return h;
  });
  const HTK: Record<string, Ht> = Object.fromEntries(HTO.map((h) => [h.k, h]));
  const seqHt = () => input.htSeq.map((k) => HTK[k]).filter(Boolean);
  const AC: Ac[] = input.acsr.map((a) => structuredClone(a));
  const PEND: [Fifo, number, string][] = [];
  const addTomorrow = (f: Fifo, q: number, src: string) => {
    PEND.push([f, q, src]);
    f.pend += q;
  };
  const state = { armType: null as string | null, e22: null as string | null, sioKv: null as number | null, sioHalted: false, cure: [] as [Ht, number][], bun: 0, e51: null as string | null, e51left: 1.0 };

  // stock caps count only stock of lots up to the given run (later lots' stock never blocks an earlier lot – strict lot order)
  const insWait = (laym: string | undefined, upto = 999) => psum(LTO.filter((o) => o.lay === laym && o.run <= upto).flatMap((o) => o.P.map((p) => p.ins.w())));
  const laidWait = (laym: string, upto = 999) => psum(LTO.filter((o) => o.lay === laym && o.run <= upto).map((o) => o.laid.w() + (o.A > EPS ? o.inn.w() : 0)));
  const condWait = (insm: string) => psum(LTO.filter((o) => (o.insm ?? "Extruder 22") === insm).flatMap((o) => o.P.map((p) => p.cs.w())));
  const layReady = (o: Ord) => (o.P.length ? Math.min(...o.P.map((p) => p.ins.tot() / p.r)) : 0);
  const ltParts = (m: string) => {
    const js: [Ord, Part][] = [];
    for (const o of LTO)
      for (const p of o.P) {
        if (p.cm !== m) continue;
        if (p.C > EPS && (m !== "MS-11" || sizeNo(p.sz) > 300) && (m !== "MS-14" || sizeNo(p.sz) <= 300)) js.push([o, p]);
      }
    return js;
  };

  for (let d = 0; d < H; d++) {
    PEND.length = 0;
    // ---------- conductor ----------
    // MS-14: running order first, then lot run order · 12.6 core km/day · <=21 core km waiting per order
    {
      const ords = LTO.filter((o) => o.P.some((p) => p.C > EPS && (o.cond === "MS-14" || (o.cond === "MS-11" && sizeNo(p.sz) <= 300))));
      ords.sort(by((o) => [o.gr ? 0 : 1, md.ms14First.includes(o.k) ? 0 : 1, o.run, o.k]));
      // MD 03-Dec-26 machine utilisation: MS-14 runs a full day (12.6 core km) or stays off · no 25% per-core limit
      const plan14: [Ord, Part, number][] = [];
      const used: Record<string, number> = {};
      let gl = 32 - condWait("Extruder 22");
      let left = 12.6;
      const planned = (p: Part) => psum(plan14.filter(([, pp]) => pp === p).map(([, , q]) => q));
      for (const o of ords) {
        while (left > 0.05) {
          const cand = o.P.filter((p) => p.C - planned(p) > EPS && sizeNo(p.sz) <= 300);
          if (!cand.length) break;
          const room = Math.min(21 - psum(o.P.map((q) => q.cs.w())) - (used[o.k] ?? 0), gl);
          if (room <= 0.05) break;
          const p = minBy(cand, (p) => [(p.ins.w() + p.cs.w() + planned(p)) / p.r, p.t]);
          const q = Math.min(p.C - planned(p), left, room);
          if (q <= 0.004) break;
          plan14.push([o, p, q]);
          used[o.k] = (used[o.k] ?? 0) + q;
          gl -= q;
          left -= q;
        }
      }
      const tot14 = psum(plan14.map(([, , q]) => q));
      const rest14 = psum(ords.flatMap((o) => o.P.filter((p) => sizeNo(p.sz) <= 300 && p.C > EPS).map((p) => p.C)));
      if (plan14.length && (tot14 >= 12.6 - 0.05 || tot14 >= rest14 - 0.05)) {
        for (const [o, p, q] of plan14) {
          p.C -= q;
          addTomorrow(p.cs, q, `MS-14 · ${ds(d)}`);
          rec(d, "MS-14", o, md.dec10 ? condJob(p.sz, p.cn) : "Conductor · 19-wire", `${p.sz} – ${p.t} core`, q, "core km", p.bomC, "Aluminium wire · WD14");
        }
      }
    }
    // Skip (12+7)-2 (MD 30-Nov / 03-Dec-26): taped conductor 18 core km/day · 70 sq mm compact 55 core km/day
    // machine utilisation rule: one job a day, run a full day or stay off (last part of an order excepted)
    {
      let usedS2 = false;
      for (const o of LTO.filter((o) => o.taped && o.cond === "Skip (12+7)-2")) {
        const p = o.P[0];
        if (p.C <= EPS || usedS2) continue;
        const room = Math.min(36 - p.cs.w(), 40 - condWait("Extruder 35"));
        const q = Math.min(p.C, 18.0, room);
        if (q >= 18.0 - 0.05 || (q >= p.C - 0.05 && q > 0.05)) {
          p.C -= q;
          usedS2 = true;
          addTomorrow(p.cs, q, `Skip (12+7)-2 · ${ds(d)}`);
          rec(d, "Skip (12+7)-2", o, "Conductor · 7-wire · taped", `${p.sz} – FULL core`, q, "core km", p.bomC, "Aluminium wire · WD14");
        }
      }
      const s2 = LTO.filter((o) => !o.taped).flatMap((o) => o.P.filter((p) => p.cm === "Skip (12+7)-2" && p.C > EPS).map((p) => [o, p] as const));
      for (const [o, p] of s2) {
        if (usedS2) break;
        const q = Math.min(p.C, 55.0, 60 - p.cs.w());
        if (!(q >= 55.0 - 0.05 || (q >= p.C - 0.05 && q > 0.05))) continue;
        p.C -= q;
        usedS2 = true;
        addTomorrow(p.cs, q, `Skip (12+7)-2 · ${ds(d)}`);
        rec(d, "Skip (12+7)-2", o, "Conductor · compact", `${p.sz} – ${p.t} core`, q, "core km", p.bomC, "Aluminium wire · WD14");
      }
    }
    // Buncher 4 (MD 03-Dec-26): 30 core km a shift · single shift · block of 2 to 3 days when 2 full days fit (cap 90 core km)
    {
      const bj = LTO.flatMap((o) => o.P.filter((p) => p.cm === "Buncher 4" && p.C > EPS).map((p) => [o, p] as const));
      if (bj.length) {
        const [o, p] = bj[0];
        if (state.bun <= 0 && 90 - p.cs.w() >= 60 - EPS) state.bun = Math.min(3, Math.ceil(p.C / 30.0));
        if (state.bun > 0) {
          const q = Math.min(p.C, 30.0, 90 - p.cs.w());
          if (q > 0.05) {
            p.C -= q;
            state.bun -= 1;
            addTomorrow(p.cs, q, `Buncher 4 · ${ds(d)}`);
            rec(d, "Buncher 4", o, "Conductor · compact", `${p.sz} – ${p.t} core`, q, "core km", p.bomC, "Aluminium wire · WD14", "Day shift only");
          } else state.bun = 0;
        }
      }
    }
    // Skip 10: 7-wire core for the 19-wire phase conductor of the AB cable order (MD 03-Dec-26), after the first ACSR orders
    let coreToday = false;
    const ab = md.skip1Order ? O[md.skip1Order] : undefined;
    if (ab) {
      const p0 = ab.P[0];
      const raccLeft = psum(AC.filter((a) => md.skip10CoreAfter.includes(a.k)).map((a) => a.bal));
      if (raccLeft <= EPS && p0.C - ab.core7.w() > EPS) {
        const q = Math.min(p0.C - ab.core7.w(), 60.0);
        if (q > 0.05) {
          addTomorrow(ab.core7, q, `Skip 10 · ${ds(d)}`);
          rec(d, "Skip 10", ab, "7-wire core · for 19-wire", `${p0.sz} – core`, q, "km", null, "Aluminium wire · WD14");
          coreToday = true;
        }
      }
      // Skip (12+7)-1: 19-wire compact phase conductor (core from Skip 10), then the alloy 7-wire messenger · 11 t Al/day
      let cap = 1.0;
      for (const p of ab.P) {
        if (p.C <= EPS || cap <= EPS) continue;
        if (p.cs.w() >= 40 - EPS) continue;
        const kg = psum(bomOf(p.bomC).filter(([m]) => m.toLowerCase().includes("rod")).map(([, k]) => k));
        const rate = 11000 / kg;
        const avail = p.t === "FULL" ? ab.core7.tot() : 1e9;
        const q = Math.min(p.C, cap * rate, avail, 40 - p.cs.w());
        if (q <= 0.004) continue;
        if (p.t === "FULL") ab.core7.take(q);
        p.C -= q;
        cap -= q / rate;
        addTomorrow(p.cs, q, `Skip (12+7)-1 · ${ds(d)}`);
        const full = p.t === "FULL";
        rec(d, "Skip (12+7)-1", ab, full ? "Conductor · 19-wire compact" : "Conductor · 7-wire · alloy", `${p.sz} – ${full ? "phase" : "messenger"} core`, q, "core km", p.bomC,
          full ? "7-wire core · Skip 10 · Aluminium wire · WD14" : "Alloy wire · WD14");
      }
    }
    // Skip 11: small conductor, lot run order, 60 core km/day
    {
      let cap = 1.0;
      for (const [o, p] of ltParts("Skip 11").sort(by(([o]) => [o.run, o.k]))) {
        if (cap <= EPS) break;
        const lim = o.abc ? 60 : 21;
        if (p.cs.w() >= lim - EPS) continue;
        const q = Math.min(p.C, cap * 60.0, lim - p.cs.w());
        if (q <= 0.004) continue;
        p.C -= q;
        cap -= q / 60.0;
        addTomorrow(p.cs, q, `Skip 11 · ${ds(d)}`);
        const alloy = bomOf(p.bomC).some(([m]) => m.toLowerCase().includes("alloy"));
        rec(d, "Skip 11", o, alloy ? "Conductor · 7-wire · alloy" : "Conductor · 7-wire", `${p.sz} – ${p.t === "MSGR" ? "messenger" : "FULL"} core`, q, "core km", p.bomC,
          alloy ? "Alloy wire · WD14" : "Aluminium wire · WD14");
      }
    }
    // MS-11 (MD 03-Dec-26): 7 core km a shift · one shift while Sioplas 4 runs 33 kV, two at 11 kV · HT conductor ≤ 27 core km ahead
    {
      const nxtH = seqHt().find((h) => h.I > EPS);
      let room = 27 - psum(HTO.map((x) => x.cs.w()));
      const htLeft = psum(HTO.map((h) => h.C));
      const want = nxtH && nxtH.kv === 33 ? 1 : 2;
      let htShifts = Math.min(want, Math.floor((room + EPS) / 7.0));
      if (htShifts === 0 && 0 < htLeft && htLeft <= room + EPS) htShifts = 1; // last part of a job
      const ltJobs = ltParts("MS-11");
      const shifts = htShifts > 0 ? htShifts : ltJobs.length ? 1 : 0; // HT stock full – one shift for the LT shaped conductor
      let cap = 7.0 * shifts;
      const label = shifts === 1 ? "Day shift only" : `${shifts} shifts`;
      // MD 10-Dec-26: 37-wire need a day = what Sioplas 4 takes of a ≤ 37-wire HT conductor (LT ≤ 300 sq mm is on MS-14)
      const h37 = seqHt().find((h) => h.I > EPS && wiresOf(sizeNo(h.sz)) <= 37);
      if (h37) need37 = Math.max(need37, h37.kv === 33 ? 6.0 : 10.0);
      if (htLeft > EPS && htShifts > 0) {
        for (const h of seqHt()) {
          if (h.C <= EPS || cap <= EPS || room <= EPS) continue;
          const q = Math.min(h.C, cap, room);
          if (q <= 0.004) break;
          h.C -= q;
          cap -= q;
          room -= q;
          addTomorrow(h.cs, q, `MS-11 · ${ds(d)}`);
          rec(d, "MS-11", h, "HT conductor", `${h.sz} – FULL core`, q, "core km", h.bomC, "Aluminium wire · WD14", label);
        }
      }
      for (const [o, p] of ltJobs) {
        if (cap <= EPS) break;
        const q = Math.min(p.C, cap);
        if (q <= 0.004) continue;
        p.C -= q;
        cap -= q;
        addTomorrow(p.cs, q, `MS-11 · ${ds(d)}`);
        rec(d, "MS-11", o, md.dec10 ? condJob(p.sz, p.cn) : "Conductor · shaped", `${p.sz} – ${p.t} core`, q, "core km", p.bomC, "Aluminium wire · WD14", label);
      }
    }
    // ACSR (MD 02/03-Dec-26): first orders on Skip 8 and Skip 10, 60 km/day each; then lot run order
    for (const [mach, first] of Object.entries(md.acsrFirst)) {
      const rate = 60.0;
      let cap = mach === "Skip 10" && coreToday ? 0.0 : rate;
      const firsts = Object.values(md.acsrFirst);
      for (const a of [...AC].sort(by((x) => [x.k === first ? 0 : 1, firsts.includes(x.k) ? 0 : 1, LOTRUN[x.lot], x.k]))) {
        if (a.bal <= EPS || cap <= EPS) continue;
        const q = Math.min(a.bal, cap);
        a.bal -= q;
        cap -= q;
        a.made = (a.made ?? 0) + q;
        if (!a.mpd) {
          // drum_asm.py: no drum in the RAW MATERIALS REQUIREMENT sheet = no drums counted, Samrat to fill
          rec(d, mach, a, "ACSR on FG drums", "–", q, "km", a.bom, "Aluminium wire · WD17", "Drum size not in RM Requirement sheet – Samrat to fill");
          continue;
        }
        const n =Math.ceil(Math.round(((a.made * 1000) / a.mpd) * 1e6) / 1e6) - (a.drums ?? 0);
        a.drums = (a.drums ?? 0) + n;
        rec(d, mach, a, "ACSR on FG drums", "–", q, "km", a.bom, "Aluminium wire · WD17", `FG drums ${n} × ${a.drum} (${a.mpd.toLocaleString("en-US")} m) · assemble day before`);
      }
    }
    // ---------- insulation ----------
    // Extruder 35: lot run order, insulated waiting for Laying 7 <= 44
    {
      let cap = 1.0;
      for (const o of LTO.filter((o) => o.insm === "Extruder 35")) {
        const p = o.P[0];
        if (p.I <= EPS || cap <= EPS) continue;
        const r35 = xrate("Extruder 35", p.bomI);
        const qf = Math.min(p.I, p.cs.tot(), cap * r35);
        const q = Math.min(qf, 44 - insWait("Laying 7", o.run));
        if (q < qf - 0.004) xwhy("Extruder 35", d, "LIMIT");
        else if (qf < cap * r35 - 0.004) xwhy("Extruder 35", d, p.cs.tot() < p.I - 0.004 ? "FEED" : "BAL");
        if (q <= 0.004) continue;
        const src = p.cs.take(q);
        p.I -= q;
        cap -= q / r35;
        xuse("Extruder 35", d, q, r35, p.bomI);
        addTomorrow(p.ins, q, `Extruder 35 · ${ds(d)}`);
        rec(d, "Extruder 35", o, "Insulation · XLPE", `${p.sz} – FULL core`, q, "core km", p.bomI, `Conductor · ${s(src)}`);
      }
    }
    // Extruder 22: all other LT insulation; PVC / XLPE batches
    {
      type J = [Ord, Part, number, number, string];
      const js0: J[] = [];
      for (const o of LTO) {
        if ((o.insm ?? "Extruder 22") !== "Extruder 22") continue;
        for (const p of o.P) {
          if (p.I <= EPS) continue;
          const rate = xrate("Extruder 22", p.bomI);
          const capw = o.lay === "ABC" ? 999 : o.lay === "Laying 5" || o.lay === "DT-9" ? 26 : 44;
          const lead = Math.max(...o.P.map((x) => x.ins.w() / x.r));
          const catchUp = Math.max(0.0, (lead - p.ins.w() / p.r) * p.r);
          const room = o.gr ? 999 : Math.max(0, capw - insWait(o.lay, o.run), catchUp);
          const qf = Math.min(p.I, p.cs.tot());
          const q = Math.min(qf, room);
          if (q < qf - 0.004) xwhy("Extruder 22", d, "LIMIT");
          else if (p.cs.tot() < p.I - 0.004) xwhy("Extruder 22", d, "FEED");
          js0.push([o, p, rate, q, o.ins ?? "XLPE"]);
        }
      }
      const js = js0.filter((j) => j[3] > 0.05);
      if (js.length) {
        let cur = state.e22;
        const work: Record<string, number> = { PVC: psum(js.filter((j) => j[4] === "PVC").map((j) => j[3] / j[2])), XLPE: psum(js.filter((j) => j[4] === "XLPE").map((j) => j[3] / j[2])) };
        const first = minBy(js, (j) => [j[0].run, j[0].k]);
        if (cur === null || (work[cur] ?? 0) < 0.5 - EPS) {
          const other = cur === "PVC" ? "XLPE" : "PVC";
          if (cur === null || (work[other] ?? 0) > 0) cur = cur === null ? first[4] : (work[other] ?? 0) > 0 ? other : cur;
        }
        const grj = js.filter((j) => j[0].gr).sort(by((j) => [j[0].k, j[1].t]));
        if (grj.length && !grj.some((j) => j[4] === cur)) cur = grj[0][4];
        let change = state.e22 !== null && cur !== state.e22;
        state.e22 = cur;
        let cap = 1.0;
        for (const [o, p, rate, q0, comp] of js.filter((j) => j[4] === cur).sort(by((j) => [j[0].run, j[0].k, j[1].t]))) {
          const q = Math.min(q0, cap * rate, p.I, p.cs.tot());
          if (q <= 0.004 || cap <= EPS) continue;
          const src = p.cs.take(q);
          p.I -= q;
          cap -= q / rate;
          xuse("Extruder 22", d, q, rate, p.bomI);
          addTomorrow(p.ins, q, `Extruder 22 · ${ds(d)}`);
          rec(d, "Extruder 22", o, `Insulation · ${comp}`, `${p.sz} – ${p.t} core`, q, "core km", p.bomI, `Conductor · ${s(src)}`, change ? "Compound change" : "");
          change = false;
        }
      }
    }
    // Extruder 51: AB cable (MD 02-Dec-26), one order at a time: XLPE insulation of all cores, then PVC outer core
    {
      const e51 = LTO.filter((o) => o.insm === "Extruder 51" && (o.P.some((p) => p.I > EPS) || o.P.some((p) => p.O > EPS)));
      let cap = 1.0;
      if (e51.length) {
        const o = e51[0];
        if (o.P.some((p) => p.I > EPS)) {
          let change = state.e51 === "PVC";
          const ps = o.oc ? o.P : [...o.P].sort(by((p) => [(p.I0 - p.I) / p.r]));
          for (const p of ps) {
            if (p.I <= EPS || cap <= EPS) continue;
            const r51 = xrate("Extruder 51", p.bomI);
            let q = Math.min(p.I, p.cs.tot(), cap * r51);
            if (p.cs.tot() < Math.min(p.I, cap * r51) - 0.004) xwhy("Extruder 51", d, "FEED");
            if (q <= 0.004) continue;
            if (change) {
              cap = Math.min(cap, 0.5);
              q = Math.min(q, cap * r51);
              xwhy("Extruder 51", d, "CHANGE");
            }
            const src = p.cs.take(q);
            p.I -= q;
            cap -= q / r51;
            xuse("Extruder 51", d, q, r51, p.bomI);
            addTomorrow(p.ins, q, `Extruder 51 · ${ds(d)}`);
            const core = o.k !== md.skip1Order ? `${p.sz} – ${p.t === "MSGR" ? "messenger" : p.t} core` : `${p.sz} – ${p.t} core`;
            rec(d, "Extruder 51", o, "Insulation · XLPE", core, q, "core km", p.bomI, `Conductor · ${s(src)}`, change ? "Compound change" : "");
            change = false;
            state.e51 = "XLPE";
          }
        } else {
          let change = state.e51 !== "PVC";
          if (change) {
            cap = 0.5;
            xwhy("Extruder 51", d, "CHANGE");
          }
          for (const p of o.P) {
            if (p.O <= EPS || cap <= EPS) continue;
            const r51 = xrate("Extruder 51", p.bomO);
            const q = Math.min(p.O, p.ins.tot(), cap * r51);
            if (p.ins.tot() < Math.min(p.O, cap * r51) - 0.004) xwhy("Extruder 51", d, "FEED");
            if (q <= 0.004) continue;
            const src = p.ins.take(q);
            p.O -= q;
            cap -= q / r51;
            xuse("Extruder 51", d, q, r51, p.bomO);
            addTomorrow(p.oc, q, `Extruder 51 · ${ds(d)}`);
            rec(d, "Extruder 51", o, "Insulation · PVC outer core", `${p.sz} – ${p.t} core`, q, "core km", p.bomO, `XLPE core · ${s(src)}`, change ? "Compound change" : "");
            change = false;
            state.e51 = "PVC";
          }
        }
      }
      state.e51left = e51.length ? Math.max(0.0, cap) : 1.0; // Extruder 51 sheath gets only the capacity left after insulation
    }
    // Sioplas 4: fixed sequence, 33 kV 6 / 11 kV 10 core km/day, 1-day halt at a 33/11 kV change
    {
      const seq = seqHt();
      const nxt = seq.find((h) => h.I > EPS);
      const curedToday: [Ht, number][] = [];
      if (nxt) {
        if (state.sioKv !== null && nxt.kv !== state.sioKv && !state.sioHalted) {
          state.sioHalted = true;
          ROWS.push({ d, machine: "Sioplas 4", k: "halt", po: "–", mc: "", pc: "Halt · 33 / 11 kV change", job: "Halt", core: "–", lot: "–", qty: 0, unit: "", mat: {}, feed: "–", extra: "Halt" });
        } else {
          let cap = 1.0;
          for (const h of seq) {
            if (h.I <= EPS || cap <= EPS) continue;
            if (state.sioKv !== null && h.kv !== state.sioKv) {
              if (state.sioHalted) {
                state.sioKv = h.kv;
                state.sioHalted = false;
              } else break;
            }
            const rate = h.kv === 33 ? 6.0 : 10.0;
            const q = Math.min(h.I, h.cs.tot(), cap * rate);
            if (q <= 0.004) break;
            const src = h.cs.take(q);
            h.I -= q;
            cap -= q / rate;
            state.sioKv = h.kv;
            curedToday.push([h, q]);
            rec(d, "Sioplas 4", h, `HT insulation ${h.kv} kV`, `${h.sz} – FULL core`, q, "core km", h.bomI, `Conductor · ${s(src)}`);
          }
        }
      }
      for (const [h, q] of state.cure) rec(d, "Boiler 7", h, "Curing", `${h.sz} – FULL core`, q, "core km", null, `Sioplas 4 · ${ds(d - 1)}`, "then to Poly Park");
      state.cure = curedToday;
    }
    // ---------- laying ----------
    // DT-9 (MD 10-Dec-26): as Laying 5 (strict lot order, priority party) at shaped 8 / round 12 km a day; AB cable with
    // a PVC outer core too (12 km a day), laid from the outer core and not inner-sheathed
    for (const [laym, capw] of [["Laying 5", 22], ["Laying 7", 22], ["DT-9", 22]] as const) {
      let cap = 1.0;
      const lq = LTO.filter((o) => o.lay === laym && o.L > EPS);
      const r0 = lq.length ? Math.min(...lq.map((o) => o.run)) : 0; // MD 03-Dec-26: strict Club & Run lot run order
      for (const o of lq.filter((o) => o.run === r0)) {
        if (o.L <= EPS || cap <= EPS) continue;
        const szn = sizeNo(o.P[0].sz);
        const dt9 = laym === "DT-9";
        const rate = dt9 ? dt9Rate(shapeOf(o.P[0].cn), !!o.abc) : szn >= 300 ? 3.0 : laym === "Laying 7" || !o.big ? 7.0 : 5.0;
        const fk = o.abc && o.oc ? "oc" : "ins";
        const ready = Math.min(...o.P.map((p) => p[fk].tot() / p.r));
        const q = Math.min(o.L, ready, cap * rate, o.gr ? 999 : Math.max(0, capw - laidWait(laym, r0)));
        if (q <= 0.004) continue;
        let src: string | null = null;
        for (const p of o.P) src = p[fk].take(q * p.r) ?? src;
        o.L -= q;
        cap -= q / rate;
        if (o.abc) {
          rec(d, laym, o, "AB cable laying", "–", q, "km", o.bomL, `${fk === "oc" ? "Outer core" : "Insulated core"} · ${s(src)}`);
          continue;
        }
        addTomorrow(o.laid, q, `${laym} · ${ds(d)}`);
        rec(d, laym, o, "Laying", "–", q, "km", o.bomL, `Insulated core · ${s(src)}`);
      }
    }
    // Skip 1602 (SKIP 1600 - 2): AB cable laying · day shift only · 15 km/day
    {
      let cap = 1.0;
      for (const o of LTO.filter((o) => o.abc && o.lay !== "DT-9")) {
        if (o.L <= EPS || cap <= EPS) continue;
        const fk = o.oc ? "oc" : "ins";
        const ready = Math.min(...o.P.map((p) => p[fk].tot() / p.r));
        const q = Math.min(o.L, ready, cap * 15.0);
        if (q <= 0.004) continue;
        let src: string | null = null;
        for (const p of o.P) src = p[fk].take(q * p.r) ?? src;
        o.L -= q;
        cap -= q / 15.0;
        rec(d, "Skip 1602", o, "AB cable laying", "–", q, "km", o.bomL, `${fk === "oc" ? "Outer core" : "Insulated core"} · ${s(src)}`);
      }
    }
    // ---------- armouring ----------
    // MD 03-Dec-26: strictly in Club & Run lot run order – one lot (one armour type) till finished, then the next lot
    {
      let cap = 1.0;
      const aq = LTO.filter((o) => o.A > EPS);
      const r0 = aq.length ? Math.min(...aq.map((o) => o.run)) : 0;
      const av = aq.filter((o) => o.run === r0 && o.inn.tot() > 0.004);
      if (av.length) {
        const cur = av[0].arm;
        let change = state.armType !== null && cur !== state.armType;
        state.armType = cur;
        for (const o of av.filter((o) => o.arm === cur)) {
          if (cap <= EPS) break;
          const rate = o.big ? 7.0 : 10.0;
          const q = Math.min(o.A, o.inn.tot(), cap * rate);
          if (q <= 0.004) continue;
          const src = o.inn.take(q);
          o.A -= q;
          cap -= q / rate;
          addTomorrow(o.armd, q, `Armouring 5 · ${ds(d)}`);
          rec(d, "Armouring 5", o, `Armouring · ${o.arm}`, "–", q, "km", o.bomA, `Inner-sheathed · ${s(src)}`, change ? "Strip change" : "");
          change = false;
        }
      }
    }
    // ---------- sheathing (Ext 51 / 52) ----------
    // MD rule 28-Nov-26: HDPE outer sheath cannot run on Extruder 51 (no hot-water arrangement) -> Extruder 52
    for (const o of LTO) if (o.osh === undefined) o.osh = bomOf(o.bomF).some(([m]) => m.includes("HDPE")) && o.sh === "Extruder 51" ? "Extruder 52" : o.sh;
    for (const ext of ["Extruder 51", "Extruder 52"]) {
      const CAP = [ext === "Extruder 51" ? state.e51left : 1.0];
      const mine = LTO.filter((o) => o.sh === ext);
      const inner = (limit: number) => {
        const nq = mine.filter((o) => o.N > EPS);
        const r0 = nq.length ? Math.min(...nq.map((o) => o.run)) : 0;
        for (const o of nq.filter((o) => o.run === r0)) {
          const cap = CAP[0];
          if (cap <= EPS) return;
          const stock = psum(mine.filter((x) => x.A > EPS && x.run <= r0).map((x) => x.inn.w()));
          if (stock >= limit - EPS && !o.gr) {
            if (o.laid.tot() > 0.004) xwhy(ext, d, "LIMIT");
            return;
          }
          if (o.N <= EPS) continue;
          const rate = xrate(ext, o.bomN);
          const qf = Math.min(o.N, o.laid.tot(), cap * rate);
          const q = Math.min(qf, o.gr ? 999 : limit - stock);
          if (q < qf - 0.004) xwhy(ext, d, "LIMIT");
          else if (o.laid.tot() < Math.min(o.N, cap * rate) - 0.004) xwhy(ext, d, "FEED");
          if (q <= 0.004) continue;
          const src = o.laid.take(q);
          o.N -= q;
          CAP[0] -= q / rate;
          xuse(ext, d, q, rate, o.bomN);
          addTomorrow(o.inn, q, `${ext} · ${ds(d)}`);
          rec(d, ext, o, "Inner sheath", "–", q, "km", o.bomN, `Laid cable · ${s(src)}`);
        }
      };
      const omine = LTO.filter((o) => (o.osh ?? o.sh) === ext);
      const outer = () => {
        const fq = omine.filter((o) => o.F > EPS);
        const r0 = fq.length ? Math.min(...fq.map((o) => o.run)) : 0;
        for (const o of fq.filter((o) => o.run === r0)) {
          const cap = CAP[0];
          if (cap <= EPS) return;
          if (o.F <= EPS) continue;
          const rate = xrate(ext, o.bomF);
          const q = Math.min(o.F, o.armd.tot(), cap * rate);
          if (o.armd.tot() < Math.min(o.F, cap * rate) - 0.004) xwhy(ext, d, "FEED");
          if (q <= 0.004) continue;
          const src = o.armd.take(q);
          o.F -= q;
          CAP[0] -= q / rate;
          xuse(ext, d, q, rate, o.bomF);
          rec(d, ext, o, "Outer sheath", "–", q, "km", o.bomF, `Armoured cable · ${s(src)}`);
        }
      };
      inner(9.0);
      outer();
      inner(16.0);
    }
    // ---------- end of day: production usable next day ----------
    for (const [f, q, src] of PEND) {
      f.add(q, src);
      f.pend = 0.0;
    }
  }

  // same job on the same day in one line
  const merged = new Map<string, No3Row>();
  const out: No3Row[] = [];
  for (const r of ROWS) {
    const key = JSON.stringify([r.d, r.machine, r.k, r.job, r.core, r.unit, r.feed, r.extra]);
    const t = merged.get(key);
    if (r.k !== "halt" && t) {
      t.qty += r.qty;
      for (const [a, b] of Object.entries(r.mat)) t.mat[a] = (t.mat[a] ?? 0) + b;
    } else {
      merged.set(key, r);
      out.push(r);
    }
  }
  const last = Math.max(...out.filter((r) => r.qty > 0).map((r) => r.d));
  const left: Record<string, number> = {};
  for (const o of LTO) {
    for (const p of o.P) {
      if (p.C > 0.05) left[`${o.k} conductor ${p.t}`] = p.C;
      if (p.I > 0.05) left[`${o.k} insulation ${p.t}`] = p.I;
    }
    for (const st of ["L", "N", "A", "F"] as const) if (o[st] > 0.05) left[`${o.k} ${st}`] = o[st];
  }
  for (const h of HTO) if (h.I > 0.05) left[`${h.k} HT ins`] = h.I;
  for (const a of AC) if (a.bal > 0.05) left[`${a.k} ACSR`] = a.bal;

  // lot run order check (MD rule 03-Dec-26)
  const runOf = new Map(LTO.map((o) => [o.k, o.run]));
  const lotBreaks: No3Plan["lotBreaks"] = [];
  for (const st of ["Laying", "Armouring", "Inner", "Outer"]) {
    for (const m of [...new Set(out.filter((r) => r.job.startsWith(st)).map((r) => r.machine))].sort()) {
      const seq = out.filter((r) => r.machine === m && r.job.startsWith(st) && r.qty > 0 && runOf.has(r.k)).sort((a, b) => a.d - b.d);
      let mx: No3Row | null = null;
      for (const r of seq) {
        if (mx && runOf.get(r.k)! < runOf.get(mx.k)!) lotBreaks.push([m, st, ds(r.d), `${r.k} · ${r.lot}`, `${mx.k} · ${mx.lot}`]);
        if (!mx || runOf.get(r.k)! >= runOf.get(mx.k)!) mx = r;
      }
    }
  }
  // extruder capacity check (MD rule 03-Dec-26)
  const xchk: Record<string, XCheck> = {};
  for (const [key, { used, kg, why }] of XDAY) {
    if (used <= 0.0005) continue;
    const m = key.slice(0, key.lastIndexOf("|"));
    const x = (xchk[m] ??= { days: 0, full: 0, feed: 0, limit: 0, other: 0, kg: 0 });
    x.days += 1;
    x.kg += kg;
    if (used >= 0.97) x.full += 1;
    else if (why.has("LIMIT")) x.limit += 1;
    else if (why.has("FEED") || why.has("CHANGE") || why.has("BAL")) x.feed += 1;
    else x.other += 1;
  }
  // MS-11 job table (MD 10-Dec-26)
  let ms11: No3Plan["ms11"];
  if (md.dec10) {
    const jobs = new Map<string, Ms11Job>();
    for (const r of out.filter((r) => r.machine === "MS-11" && r.qty > 0)) {
      const sz = r.core.split(" – ")[0];
      const ht = HTK[r.k];
      const cn = ht ? ht.cn : O[r.k]?.P.find((p) => p.sz === sz)?.cn;
      const key = `${r.k}|${r.core}`;
      const j = jobs.get(key);
      if (j) {
        j.qty += r.qty;
        j.to = ds(r.d);
        continue;
      }
      const shape = shapeOf(cn), taped = tapedOf(cn), wires = wiresOf(sizeNo(sz));
      jobs.set(key, {
        order: r.k, cable: r.pc, conductor: r.core, qty: r.qty, from: ds(r.d), to: ds(r.d), sfgName: cn ?? "", shape: shape ?? "to confirm", taped,
        wiresMin: wiresIsMin(sizeNo(sz)), wires, config: ms11Configs(wires, shape, taped).map((c, i) => (i ? ` (split mode: ${c})` : c)).join(""),
      });
    }
    // shortcut: MS-11 is always planned single (7 core km a shift); split mode is only reported – MS-19 / split capacity is
    // "to confirm" (Praveen). Plan MS-19 + MS-11 split once the capacities come.
    ms11 = { jobs: [...jobs.values()], need37, mode: ms11Mode(need37) };
  }
  return { rows: out, last, left, lotBreaks, xchk, xday: XDAY, ...(ms11 ? { ms11 } : {}) };
}
