// Poly Park HT production plan, conductor to outer sheath (MD rules of 11-Dec-26, section I). Day by day, every
// calendar day as on the Kharagpur cards (A2): lots in Club & Run order (I5), the armour size campaign first on the
// armouring machines (C5), the first machine choice until it is full (I3), plan = km / rule rate (I4), and the feed
// check per order and stage on what the stage before finished up to the day before (I2). Nothing is guessed (I7):
// a stage whose machine or rate is to confirm is not planned and is listed with its code.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { addDays } from "../cards/calendar.ts";
import { doneOf, stageOf, type Clone } from "../cards/clone.ts";
import { parseArmour, type Armour } from "../club/polypark.ts";
import { PP_SERIES } from "./club-sync.ts";
import { coresOf, HOLD, HOLD_TEXT, HT_RULES, HT_STAGES, htRoutes, kvOf, sqmmOf, STAGE_LABEL, unitOf, CORE_STAGES, type HtItem, type HtStage, type Route } from "./ht-rules.ts";

/** Settings key of the HT plan input, stored by the Poly Park sync from a fresh SFG read (A4). */
export const PP_HT_INPUT = "pp_ht_input";
/** Settings key: the MD said to plan lots not ticked "Approved by MD" too (I6). Off unless set. */
export const PP_HT_ALL_LOTS = "pp_ht_all_lots";

export type HtLine = { stage: HtStage; item: string; net: number; done: number; unit: string; bom: string[] };
export type HtOrderIn = { prodOrder: string; mcNo: string | null; party: string | null; cable: string | null; approved: boolean; lines: HtLine[] };
export type HtInput = { pulledAt: string; orders: HtOrderIn[] };

const text = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => (Number.isFinite(Number(v)) && text(v) !== "" ? Number(v) : 0);
const L4_MC = /^L426Y/i;
/** B8: less than this share of an order left at a stage = the stage is complete. */
const LEFTOVER = 0.01;
const EPS = 1e-6;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

const SFG_STAGE: Record<string, HtStage> = {
  CONDUCTOR: "CONDUCTOR", "CONDUCTING TAPE": "CONDUCTOR_TAPING", INSULATION: "INSULATION", TAPING: "TAPING", LAYING: "LAYING", INNER: "INNER", ARMOURING: "ARMOURING", FINISH: "FINISH",
};

/** The HT power cable orders of the Poly Park series from a fresh SFG read: stage lines with net, done and BOM materials. */
export function htInputFromClone(c: Clone): HtInput {
  const inputs = new Map(c.inputs.map((x) => [text(x.line_id), x]));
  const bom = Map.groupBy(c.bom, (b) => text(b.BOM_ID));
  const rows = c.feed.filter((r) => text(r.PORD_NO).startsWith(PP_SERIES) && /^HT POWER CABLE/i.test(text(r.FG_LEVEL_4_NAME)));
  const orders: HtOrderIn[] = [];
  for (const [prodOrder, rs] of Map.groupBy(rows, (r) => text(r.PORD_NO))) {
    if (rs.some((x) => L4_MC.test(text(x.MC_NO)))) continue; // B7: L426Y is never planned
    const lines = new Map<string, HtLine & { codes: Set<string> }>();
    for (const r of rs) {
      const stage = SFG_STAGE[stageOf(text(r.SFG_LEVEL_3_NAME), text(r.SFG_LEVEL_4_NAME))];
      if (!stage) continue;
      const net = num(r.SFG_NET_ORD_QTY);
      let done = doneOf(r, c, inputs);
      if (net > 0 && net - done < LEFTOVER * net) done = net; // B8
      const code = text(r.SFG_CODE);
      const l = lines.get(stage);
      const mats = (bom.get(text(r.SFG_BOM)) ?? []).map((b) => text(b.RM_NAME)).filter(Boolean);
      if (!l) lines.set(stage, { stage, item: text(r.SFG_NAME), net, done, unit: text(r.SFG_UM) || "KM", bom: mats, codes: new Set([code]) });
      else if (!l.codes.has(code)) {
        l.codes.add(code);
        l.net += net;
        l.done += done;
        l.bom = [...new Set([...l.bom, ...mats])];
      }
    }
    const r = rs[0];
    orders.push({
      prodOrder, mcNo: text(r.MC_NO) || null, party: text(r.ACC_NAME) || null, cable: text(r.FG_ITEM_NAME) || null, approved: text(r.APPROVE_STATUS) === "APPROVED",
      lines: [...lines.values()].map(({ codes: _c, ...l }) => ({ ...l, net: r3(l.net), done: r3(Math.min(l.done, l.net)) })), // eslint-disable-line @typescript-eslint/no-unused-vars
    });
  }
  return { pulledAt: c.pulledAt, orders: orders.sort((a, b) => (a.prodOrder < b.prodOrder ? -1 : 1)) };
}

export type PlanLot = { lotNo: string; runOrder: number; approvedByMd: boolean };
export type PlanMeta = { prodOrder: string; lotNo: string | null; runOrderInLot: number | null };
export type HtRow = {
  d: number; day: string; machine: string; stage: HtStage; prodOrder: string; lotNo: string; party: string; cable: string;
  qty: number; unit: string; rate: number | null; share: number; labels: string[];
};
export type HtHeld = { prodOrder: string; lotNo: string; party: string; cable: string; stage: HtStage; left: number; unit: string; code: string; text: string };
export type HtOrderView = { prodOrder: string; lotNo: string; party: string; cable: string; kv: number | null; sqmm: number | null; cores: number | null; armour: string | null; routes: Route[]; outerEnd: string | null };
/** An order of a planned lot that is not planned at all: not an HT power cable order in SFG (J9), or not approved in ERP (B7). */
export type NotPlanned = PlanMeta & { code: string; text: string };
export type HtPlan = { d0: string; days: number; pulledAt: string; lots: string[]; rows: HtRow[]; held: HtHeld[]; orders: HtOrderView[]; notPlanned: NotPlanned[] };

type St = { stage: HtStage; net: number; done: number; planned: number; usable: number; route: Route | null; prev: HtStage | null };
type O = { kgp?: boolean; meta: PlanMeta; lot: PlanLot; inp: HtOrderIn; item: HtItem; cores: number; st: Map<HtStage, St>; chain: HtStage[]; armKey: string | null; view: HtOrderView };

const armourKey = (a: Armour | null) => (a?.size ? `${a.aluminium ? "aluminium" : "steel"} ${a.kind} ${a.size}` : null);
const KGP_LINES = new Set(HT_RULES.insulation.kgpLines);
const KV_HALT = HT_RULES.insulation.kvHaltLine;
const ARM_ORDER = ["Armouring No-1", "Armouring No-4", "Armouring 6", "Multistrand 6"];
const EXTRUDER_STAGES = new Set<HtStage>(["INNER", "FINISH"]);
/** D3: the MST-1 jobs that come first. */
const MST1_FIRST = (r: Route | null) => !!r?.classes.some((c) => c === "S61" || c === "HT_37_61");

/**
 * The plan. `counts` = the MD's wire / strip count per cable name (the SFG BOM gives none, C6). Orders are taken from
 * the lots ticked "Approved by MD" only, unless `allLots` (the MD said to include others, I6).
 */
export function planHt(p: { input: HtInput; lots: PlanLot[]; orders: PlanMeta[]; counts: Record<string, number>; allLots?: boolean; d0: string; days?: number; armourOf?: (bom: string[]) => string | null }): HtPlan {
  const days = p.days ?? 120;
  const lots = new Map(p.lots.filter((l) => p.allLots || l.approvedByMd).map((l) => [l.lotNo, l]));
  const byNo = new Map(p.input.orders.map((o) => [o.prodOrder, o]));
  const metas = p.orders
    .filter((m) => m.lotNo && lots.has(m.lotNo))
    .sort((a, b) => lots.get(a.lotNo!)!.runOrder - lots.get(b.lotNo!)!.runOrder || (a.runOrderInLot ?? 1e9) - (b.runOrderInLot ?? 1e9) || (a.prodOrder < b.prodOrder ? -1 : 1));
  const notPlanned: NotPlanned[] = metas.flatMap((m) => {
    const o = byNo.get(m.prodOrder);
    if (!o) return [{ ...m, code: "J9", text: `Not an open HT power cable order in SFG. ${HOLD_TEXT.J9}` }];
    return o.approved ? [] : [{ ...m, code: "B7", text: "Not approved in ERP: goes into no lot (B7)." }];
  });
  const armMaterial = p.armourOf ?? ((bom: string[]) => bom.find((b) => /STRIP|WIRE/i.test(b) && !/ROD/i.test(b)) ?? bom.find((b) => /ALUMIN.*ROD/i.test(b)) ?? null);

  const os: O[] = metas.filter((m) => byNo.get(m.prodOrder)?.approved).map((meta) => {
    const inp = byNo.get(meta.prodOrder)!;
    const lines = new Map(inp.lines.map((l) => [l.stage, l]));
    const material = armMaterial(lines.get("ARMOURING")?.bom ?? []);
    // Aluminium wire armour is drawn from rod in the armouring stage: the BOM names the rod, never a wire size.
    const armour = material && /ALUMIN.*ROD/i.test(material) ? { kind: "wire" as const, aluminium: true, size: null } : parseArmour(material);
    const cores = coresOf(inp.cable);
    const item: HtItem = {
      cable: inp.cable, kv: kvOf(inp.cable), sqmm: sqmmOf(inp.cable), cores,
      bom: Object.fromEntries(inp.lines.map((l) => [l.stage, l.bom])), armour, armourMaterial: material, count: p.counts[inp.cable ?? ""] ?? null,
    };
    if (lines.has("TAPING")) lines.set("TAPING_2", lines.get("TAPING")!);
    const routes = htRoutes(item, new Set(lines.keys()));
    const chain = HT_STAGES.filter((s) => routes.some((r) => r.stage === s));
    const st = new Map<HtStage, St>();
    chain.forEach((s, i) => {
      const l = lines.get(s)!;
      const k = CORE_STAGES.has(s) ? (cores ?? 1) : 1; // everything is kept in cable km inside the plan
      st.set(s, { stage: s, net: l.net / k, done: l.done / k, planned: 0, usable: 0, route: routes.find((r) => r.stage === s) ?? null, prev: i ? chain[i - 1] : null });
    });
    const lotNo = meta.lotNo!;
    const view: HtOrderView = { prodOrder: meta.prodOrder, lotNo, party: inp.party ?? "", cable: inp.cable ?? "", kv: item.kv, sqmm: item.sqmm, cores, armour: armourKey(armour) ?? material, routes, outerEnd: null };
    return { meta, lot: lots.get(lotNo)!, inp, item, cores: cores ?? 1, st, chain, armKey: armourKey(armour), view };
  });

  const rows: HtRow[] = [];
  const held: HtHeld[] = [];
  const holdOf = new Map<string, { code: string; text: string }>();
  const holdKey = (o: O, s: HtStage) => `${o.meta.prodOrder}|${s}`;
  const left = (x: St) => Math.max(0, x.net - x.done - x.planned);
  // Static holds: the route's own (I7), and J7 – SFG shows this stage done above the stage before.
  for (const o of os) {
    if (o.view.cores === null) for (const s of o.chain) holdOf.set(holdKey(o, s), { code: HOLD.noData, text: `${HOLD_TEXT[HOLD.noData]} Cores not in the item name.` });
    for (const x of o.st.values()) {
      if (x.route?.hold) holdOf.set(holdKey(o, x.stage), x.route.hold);
      // B1 / C5: lots and the size campaign go by armour size; a BOM that names none (aluminium wire from rod) cannot join one.
      else if (x.stage === "ARMOURING" && !o.armKey) holdOf.set(holdKey(o, x.stage), { code: HOLD.noData, text: `${HOLD_TEXT[HOLD.noData]} Armour size not in the armouring BOM${o.item.armourMaterial ? ` (${o.item.armourMaterial})` : ""}.` });
      const pv = x.prev ? o.st.get(x.prev)! : null;
      if (pv && x.done > pv.done + 1e-3 && left(x) > EPS) holdOf.set(holdKey(o, x.stage), { code: HOLD.J7, text: `${HOLD_TEXT.J7} SFG done: ${STAGE_LABEL[x.prev!]} ${r3(pv.done)} · ${STAGE_LABEL[x.stage]} ${r3(x.done)} cable km.` });
    }
  }
  const held_ = (o: O, s: HtStage) => holdOf.has(holdKey(o, s));
  /** Insulation still to make goes first to a Kharagpur line: what it makes reaches Poly Park after J5 days (to confirm). */
  const kgpInsulation = (o: O) => {
    const x = o.st.get("INSULATION");
    return !!x && left(x) > EPS && KGP_LINES.has(x.route?.choices[0]?.machine ?? "");
  };
  /** C5 "coming": armouring balance whose stages before it are not held and do not wait for Kharagpur core. */
  const coming = (o: O) => {
    const i = o.chain.indexOf("ARMOURING");
    return o.chain.slice(0, i).every((s) => !(left(o.st.get(s)!) > EPS && held_(o, s))) && !kgpInsulation(o) && !o.kgp;
  };

  const used = new Map<string, number>();
  const mode = new Map<string, HtStage>(); // H1: inner or outer sheath on an extruder that day
  const lastKv = new Map<string, number>(); // E5
  const armSize = new Map<string, string>(); // C5
  const before = new Map<string, { all: number; usable: number }>();
  let idle = 0;

  for (let d = 0; d < days; d++) {
    const day = addDays(p.d0, d);
    const cap = (m: string) => 1 - (used.get(`${m}|${d}`) ?? 0);
    const occupy = (m: string, share: number) => used.set(`${m}|${d}`, (used.get(`${m}|${d}`) ?? 0) + share);
    for (const o of os) for (const x of o.st.values()) before.set(holdKey(o, x.stage), { all: x.done + x.planned, usable: x.done + x.usable });
    let planned = 0;

    /** Feed of a stage today (I2): what the stage before finished up to yesterday, less what this stage has already taken. */
    const feed = (o: O, x: St) => {
      if (!x.prev) return Infinity;
      return before.get(holdKey(o, x.prev))!.usable - (x.done + x.planned);
    };
    const put = (o: O, x: St, machine: string, rate: number, qty: number, labels: string[]) => {
      const rc = CORE_STAGES.has(x.stage) ? rate / o.cores : rate;
      const q = Math.min(qty, cap(machine) * rc);
      if (q <= EPS) return 0;
      occupy(machine, q / rc);
      x.planned += q;
      if (!(x.stage === "INSULATION" && KGP_LINES.has(machine))) x.usable += q;
      else o.kgp = true; // E3: made and cured at Kharagpur, at Poly Park after J5 days (to confirm)
      const k = CORE_STAGES.has(x.stage) ? o.cores : 1;
      const party = /LASER POWER/i.test(o.inp.party ?? "") ? `${o.inp.party} · project name not in SFG (B9)` : (o.inp.party ?? "");
      rows.push({ d, day, machine, stage: x.stage, prodOrder: o.meta.prodOrder, lotNo: o.meta.lotNo!, party, cable: o.inp.cable ?? "", qty: r3(q * k), unit: unitOf(x.stage), rate, share: r3(q / rc), labels });
      planned += q;
      return q;
    };

    // C5 + I5: armouring machines keep their armour size while cable of it is ready or coming; else the next lot's size.
    for (const m of ARM_ORDER) {
      const pool = os.filter((o) => {
        const x = o.st.get("ARMOURING");
        if (!x || held_(o, "ARMOURING") || left(x) <= EPS || !o.armKey) return false;
        const ch = x.route!.choices.map((c) => c.machine);
        const i = ch.indexOf(m);
        return i >= 0 && ch.slice(0, i).every((e) => cap(e) <= EPS); // I3: a later choice only when the earlier is full
      });
      if (!pool.length) continue;
      const ready = (o: O) => Math.min(left(o.st.get("ARMOURING")!), feed(o, o.st.get("ARMOURING")!)) > EPS;
      let size = armSize.get(m) ?? null;
      let change = false;
      if (!(size && pool.some((o) => o.armKey === size && (ready(o) || coming(o))))) {
        const first = pool.find(ready);
        if (!first) continue;
        change = !!size && first.armKey !== size;
        size = first.armKey!;
        armSize.set(m, size);
      }
      for (const o of pool.filter((o) => o.armKey === size)) {
        if (cap(m) <= EPS) break;
        const x = o.st.get("ARMOURING")!;
        const q = Math.min(left(x), feed(o, x));
        if (q <= EPS) continue;
        if (put(o, x, m, x.route!.choices.find((c) => c.machine === m)!.rate!, q, change ? [`Size change → ${size}`] : []) > EPS) change = false;
      }
    }

    // Every other stage: order by order in lot order (I5), each on its first machine with room (I3).
    const mst1FirstOpen = os.some((o) => {
      const x = o.st.get("CONDUCTOR");
      return !!x && MST1_FIRST(x.route) && left(x) > EPS && !held_(o, "CONDUCTOR");
    });
    for (const o of os)
      for (const s of o.chain) {
        if (s === "ARMOURING" || held_(o, s)) continue;
        const x = o.st.get(s)!;
        let q = Math.min(left(x), feed(o, x));
        if (q <= EPS) continue;
        for (const c of x.route!.choices) {
          if (q <= EPS) break;
          if (c.rate === null) {
            // The next choice has no rule rate: what is left today waits (never planned at a guessed rate).
            holdOf.set(`${holdKey(o, s)}|later`, { code: HOLD.noRate, text: `${HOLD_TEXT[HOLD.noRate]} ${c.machine}: ${c.why}.` });
            break;
          }
          if (cap(c.machine) <= EPS) continue;
          if (EXTRUDER_STAGES.has(s) && mode.has(`${c.machine}|${d}`) && mode.get(`${c.machine}|${d}`) !== s) continue; // H1
          if (c.machine === "MST-1" && !MST1_FIRST(x.route) && mst1FirstOpen) continue; // D3
          const labels: string[] = [];
          if (c.machine === KV_HALT && o.item.kv !== null) {
            const was = lastKv.get(c.machine);
            if (was !== undefined && was !== o.item.kv) {
              if (cap(c.machine) < 1 - EPS) continue; // already running the other voltage today
              occupy(c.machine, 1);
              lastKv.set(c.machine, o.item.kv);
              rows.push({ d, day, machine: c.machine, stage: "INSULATION", prodOrder: "–", lotNo: "–", party: "–", cable: `${was} kV → ${o.item.kv} kV`, qty: 0, unit: "core km", rate: null, share: 1, labels: ["Halt · kV change (E5)"] });
              continue;
            }
          }
          const got = put(o, x, c.machine, c.rate, q, labels);
          if (got > EPS) {
            q -= got;
            if (EXTRUDER_STAGES.has(s)) mode.set(`${c.machine}|${d}`, s);
            if (c.machine === KV_HALT && o.item.kv !== null) lastKv.set(c.machine, o.item.kv);
          }
        }
      }

    idle = planned > EPS ? 0 : idle + 1;
    if (idle >= 20) break; // nothing could move for 20 days: the rest waits for a held stage
  }

  // What is left: the stage's own hold, else the hold or Kharagpur core it waits for, else not finished in the window.
  for (const o of os) {
    const fin = o.st.get("FINISH");
    if (fin && left(fin) <= 1e-3) o.view.outerEnd = rows.filter((r) => r.prodOrder === o.meta.prodOrder && r.stage === "FINISH").at(-1)?.day ?? null;
    for (const s of o.chain) {
      const x = o.st.get(s)!;
      const rest = left(x);
      if (rest <= 1e-3) continue;
      const k = CORE_STAGES.has(s) ? o.cores : 1;
      const own = holdOf.get(holdKey(o, s)) ?? holdOf.get(`${holdKey(o, s)}|later`);
      const up = o.chain.slice(0, o.chain.indexOf(s)).find((u) => holdOf.has(holdKey(o, u)) && left(o.st.get(u)!) > 1e-3);
      const why = own ?? (up ? { code: holdOf.get(holdKey(o, up))!.code, text: `Waits for ${STAGE_LABEL[up]}: ${holdOf.get(holdKey(o, up))!.text}` } : (o.kgp || kgpInsulation(o)) && o.chain.indexOf(s) > o.chain.indexOf("INSULATION") ? { code: HOLD.J5, text: HOLD_TEXT.J5 } : { code: "–", text: `Not finished within ${days} days.` });
      held.push({ prodOrder: o.meta.prodOrder, lotNo: o.meta.lotNo!, party: o.inp.party ?? "", cable: o.inp.cable ?? "", stage: s, left: r3(rest * k), unit: unitOf(s), code: why.code, text: why.text });
    }
  }
  return { d0: p.d0, days, pulledAt: p.input.pulledAt, lots: [...new Set(os.map((o) => o.meta.lotNo!))], rows, held, orders: os.map((o) => o.view), notPlanned };
}

export async function storeHtInput(db: Pick<PrismaClient, "setting">, input: HtInput) {
  const value = JSON.parse(JSON.stringify(input));
  await db.setting.upsert({
    where: { key: PP_HT_INPUT },
    create: { key: PP_HT_INPUT, value, description: "Poly Park HT cable orders from SFG: stage lines, done and BOM (HT plan input, MD rules 11-Dec-26)", updatedBy: "sync" },
    update: { value, updatedBy: "sync" },
  });
}
