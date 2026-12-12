// Poly Park HT production plan, conductor to outer sheath, by the MD's rules of 12-Dec-26 (section J). Day by day,
// every calendar day as on the Kharagpur cards: lots in lot order, the armour size campaign first on the armouring
// machines (I2), the first machine choice until it is full (J1), plan = km / rule rate, and the feed check per order
// and stage on what the stage before finished up to the day before (J2). Long runs on CCV Line, Sioplass-01 and
// Sioplass Line 2 (E5). Core made at Kharagpur is not planned here and is taken as available (E2, J4). A stage whose
// machine or rate is to confirm is not planned and is listed with its code.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { addDays } from "../cards/calendar.ts";
import { doneOf, lineKey, stageOf, type Clone } from "../cards/clone.ts";
import { countOf, parseArmour, type Armour } from "../club/polypark.ts";
import { PP_SERIES } from "./club-sync.ts";
import type { CoreTransfer } from "./kgp-transfers.ts";
import { conductorTaped, coresOf, HOLD, isOfItem, HOLD_TEXT, HT_RULES, HT_STAGES, htRoutes, kgpHod, kvOf, sqmmOf, STAGE_LABEL, unitOf, CORE_STAGES, type HtItem, type HtStage, type Route } from "./ht-rules.ts";

/** Settings key of the HT plan input, stored by the Poly Park sync from a fresh SFG read (A2). */
export const PP_HT_INPUT = "pp_ht_input";
/** The orders already under production, planned ahead of the lots (Puja, 12-Dec-26): shown as this "lot". */
export const ONGOING_LOT = "Under production";
/** Settings key: the MD said to plan lots not ticked "Approved by MD" too. Off unless set. */
export const PP_HT_ALL_LOTS = "pp_ht_all_lots";

/** A stage line of an order. `hod` = the SFG HOD of the line (E2 reads it for conductor and insulation). */
export type HtLine = { stage: HtStage; item: string; net: number; done: number; unit: string; bom: string[]; hod?: string | null };
export type HtOrderIn = { prodOrder: string; mcNo: string | null; party: string | null; cable: string | null; approved: boolean; lines: HtLine[] };
export type HtInput = { pulledAt: string; orders: HtOrderIn[] };

const text = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => (Number.isFinite(Number(v)) && text(v) !== "" ? Number(v) : 0);
const L4_MC = /^L426Y/i;
/** A4: under 1 % of a stage left = complete. */
const LEFTOVER = 0.01;
const EPS = 1e-6;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** SFG stages the plan runs; CONDUCTING TAPE is done with the conductor (C12) and is not taken. */
const SFG_STAGE: Record<string, HtStage> = { CONDUCTOR: "CONDUCTOR", INSULATION: "INSULATION", TAPING: "TAPING", LAYING: "LAYING", INNER: "INNER", ARMOURING: "ARMOURING", FINISH: "FINISH" };

/** The HT power cable orders of the Poly Park series from a fresh SFG read: stage lines with net, done (A3), HOD and BOM. */
export function htInputFromClone(c: Clone): HtInput {
  const inputs = new Map(c.inputs.map((x) => [text(x.line_id), x]));
  const bom = Map.groupBy(c.bom, (b) => text(b.BOM_ID));
  const rows = c.feed.filter((r) => text(r.PORD_NO).startsWith(PP_SERIES) && /^HT POWER CABLE/i.test(text(r.FG_LEVEL_4_NAME)));
  const orders: HtOrderIn[] = [];
  for (const [prodOrder, rs] of Map.groupBy(rows, (r) => text(r.PORD_NO))) {
    if (rs.some((x) => L4_MC.test(text(x.MC_NO)))) continue; // A1: L4 series MCs are never taken
    const lines = new Map<string, HtLine & { codes: Set<string> }>();
    for (const r of rs) {
      const stage = SFG_STAGE[stageOf(text(r.SFG_LEVEL_3_NAME), text(r.SFG_LEVEL_4_NAME))];
      if (!stage) continue;
      const net = num(r.SFG_NET_ORD_QTY);
      let done = doneOf(r, c, inputs);
      if (net > 0 && net - done < LEFTOVER * net) done = net; // A4
      const code = text(r.SFG_CODE);
      const k = lineKey(r);
      const hod = text(inputs.get(k)?.hod) || (c.splits[k] ?? []).map((s) => text(s.hod)).find(Boolean) || null;
      const l = lines.get(stage);
      const mats = (bom.get(text(r.SFG_BOM)) ?? []).map((b) => text(b.RM_NAME)).filter(Boolean);
      if (!l) lines.set(stage, { stage, item: text(r.SFG_NAME), net, done, unit: text(r.SFG_UM) || "KM", bom: mats, hod, codes: new Set([code]) });
      else if (!l.codes.has(code)) {
        l.codes.add(code);
        l.net += net;
        l.done += done;
        l.bom = [...new Set([...l.bom, ...mats])];
        l.hod ??= hod;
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

export async function storeHtInput(db: Pick<PrismaClient, "setting">, input: HtInput) {
  const value = JSON.parse(JSON.stringify(input));
  await db.setting.upsert({
    where: { key: PP_HT_INPUT },
    create: { key: PP_HT_INPUT, value, description: "Poly Park HT cable orders from SFG: stage lines, done, HOD and BOM (HT plan input, MD rules 12-Dec-26)", updatedBy: "sync" },
    update: { value, updatedBy: "sync" },
  });
}

export type PlanLot = { lotNo: string; runOrder: number; approvedByMd: boolean };
export type PlanMeta = { prodOrder: string; lotNo: string | null; runOrderInLot: number | null };
export type HtRow = {
  d: number; day: string; machine: string; stage: HtStage; prodOrder: string; lotNo: string; party: string; cable: string;
  qty: number; unit: string; rate: number | null; share: number; /** J5: where the job's input comes from */ feed: string; labels: string[];
};
export type HtHeld = { prodOrder: string; lotNo: string; party: string; cable: string; stage: HtStage; left: number; unit: string; code: string; text: string };
export type HtOrderView = {
  prodOrder: string; lotNo: string; party: string; cable: string; kv: number | null; sqmm: number | null; cores: number | null; armour: string | null;
  /** E2: "Kharagpur (HOD …)" when the core is made at Kharagpur and not planned here. */
  core: string; routes: Route[]; outerEnd: string | null;
};
/** An order of a planned lot that is not planned at all: not an HT power cable order in SFG (LT / AB rules parked, K7), or not approved in ERP. */
export type NotPlanned = PlanMeta & { code: string; text: string };
export type HtPlan = { d0: string; days: number; pulledAt: string; lots: string[]; rows: HtRow[]; held: HtHeld[]; orders: HtOrderView[]; notPlanned: NotPlanned[] };

/** `made`: what the plan made of the stage, each lot of it with the first day the next stage may use it (J2, curing). */
type Made = { q: number; from: number; machine: string; day: string };
type St = { stage: HtStage; net: number; done: number; planned: number; made: Made[]; route: Route | null; prev: HtStage | null; k: number };
type O = { meta: PlanMeta; lot: PlanLot; inp: HtOrderIn; item: HtItem; st: Map<HtStage, St>; chain: HtStage[]; armKey: string | null; group: string | null; kgpCore: boolean;
  /** Kharagpur core of the order already at Poly Park by transfer challan (core km), when the transfers have been read. */
  atPP: { km: number; challan: CoreTransfer["last"] | null } | null; view: HtOrderView };

const armourKey = (a: Armour | null) => (a?.size ? `${a.aluminium ? "aluminium" : "steel"} ${a.kind} ${a.size}` : null);
const KGP_LINES = new Set(HT_RULES.insulation.kgpLines);
const KV_HALT = HT_RULES.insulation.kvHaltLine;
const LONG = HT_RULES.insulation.longRun;
const LONG_LINES = new Set(LONG.lines);
const CURE = HT_RULES.curing;
const CURE_PP = new Set(CURE.polyPark.lines);
const CURE_KGP = new Set(CURE.kharagpur.lines);
/** Days after the day made before the next stage may use it: the next day (J2), plus curing of Poly Park Sioplas core
 *  (Puja 12-Dec-26). Kharagpur curing and truck load wait for the recipe hours and drums per truck. */
const waitDays = (stage: HtStage, machine: string) => 1 + (stage === "INSULATION" && CURE_PP.has(machine) ? CURE.polyPark.days : 0);
const ARM_ORDER = ["Armouring No-1", "Armouring No-4", "Armouring No-6", "Multistrand 6"];
const EXTRUDER_STAGES = new Set<HtStage>(["INNER", "FINISH"]);
/** D9: the MST-1 jobs that come first (61 strands, HT 37–61). */
const MST1_FIRST = (r: Route | null) => !!r?.classes.some((c) => c === "S61" || c === "HT_37_61");
/** B8 / K1: the project of a Laser Power & Infra row comes from the consignee, whose ERP field is to confirm. */
const partyText = (p: string | null) => (/LASER POWER/i.test(p ?? "") ? `${p} · project: consignee field to confirm (K1)` : (p ?? ""));

/**
 * The plan. `counts` = the wire / strip count per cable name (Strip-Wire Count tab, B5). Orders are taken from the lots
 * ticked "Approved by MD" only, unless `allLots` (the MD said to include others).
 */
export function planHt(p: { input: HtInput; lots: PlanLot[]; orders: PlanMeta[]; counts: Record<string, number>; allLots?: boolean; d0: string; days?: number;
  /** Kharagpur HT core sent to Poly Park per core item (ERP STOCK TRANSFER); without it Kharagpur core is taken as available (J4). */
  transfers?: Record<string, CoreTransfer> | null;
  /** Plan the orders already under production first, ahead of the lots (Puja, 12-Dec-26). */
  ongoing?: boolean;
}): HtPlan {
  const days = p.days ?? 120;
  const lots = new Map(p.lots.filter((l) => p.allLots || l.approvedByMd).map((l) => [l.lotNo, l]));
  const byNo = new Map(p.input.orders.map((o) => [o.prodOrder, o]));
  const inLot = p.orders.filter((m) => m.lotNo && lots.has(m.lotNo));
  // Under production (Puja, 12-Dec-26): approved in ERP, some stage done, outer sheath not complete, in no planned lot.
  // They run first, the furthest stage first so that they finish, then by production order.
  const reached = (o: HtOrderIn) => Math.max(-1, ...o.lines.filter((l) => l.done > 0).map((l) => HT_STAGES.indexOf(l.stage)));
  const finished = (o: HtOrderIn) => o.lines.some((l) => l.stage === "FINISH" && l.net > 0 && l.net - l.done < LEFTOVER * l.net);
  const taken = new Set(inLot.map((m) => m.prodOrder));
  const ongoing = p.ongoing ? p.input.orders.filter((o) => o.approved && !taken.has(o.prodOrder) && reached(o) >= 0 && !finished(o)).sort((a, b) => reached(b) - reached(a) || (a.prodOrder < b.prodOrder ? -1 : 1)) : [];
  if (ongoing.length) lots.set(ONGOING_LOT, { lotNo: ONGOING_LOT, runOrder: -Infinity, approvedByMd: true });
  const metas = [...ongoing.map((o, i) => ({ prodOrder: o.prodOrder, lotNo: ONGOING_LOT, runOrderInLot: i + 1 })), ...inLot]
    .sort((a, b) => lots.get(a.lotNo!)!.runOrder - lots.get(b.lotNo!)!.runOrder || (a.runOrderInLot ?? 1e9) - (b.runOrderInLot ?? 1e9) || (a.prodOrder < b.prodOrder ? -1 : 1));
  const notPlanned: NotPlanned[] = metas.flatMap((m) => {
    const o = byNo.get(m.prodOrder);
    if (!o) return [{ ...m, code: HOLD.K7, text: `Not an open HT power cable order in SFG. ${HOLD_TEXT.K7}` }];
    return o.approved ? [] : [{ ...m, code: "A1", text: "Not approved in ERP: goes into no lot." }];
  });

  const os: O[] = metas.filter((m) => byNo.get(m.prodOrder)?.approved).map((meta) => {
    const inp = byNo.get(meta.prodOrder)!;
    const lines = new Map(inp.lines.map((l) => [l.stage, l]));
    const armBom = lines.get("ARMOURING")?.bom ?? [];
    // B7: "Aluminium Wire Rod" = aluminium wire armour (no size); aluminium strip; steel wire / strip with size as written.
    const material = armBom.find((b) => /STRIP|WIRE/i.test(b) && !/ROD/i.test(b)) ?? armBom.find((b) => /ALUMIN.*ROD/i.test(b)) ?? null;
    const armour = material && /ALUMIN.*ROD/i.test(material) ? { kind: "wire" as const, aluminium: true, size: null } : parseArmour(material);
    const cores = coresOf(inp.cable);
    const item: HtItem = {
      cable: inp.cable, kv: kvOf(inp.cable), sqmm: sqmmOf(inp.cable), cores,
      bom: Object.fromEntries(inp.lines.map((l) => [l.stage, l.bom])), armour, armourMaterial: material, count: countOf(p.counts, inp.cable),
    };
    // E2: a Kharagpur HOD up to core = conductor and insulation are not planned here; the plan starts at taping (J4).
    const hod = [lines.get("CONDUCTOR")?.hod, lines.get("INSULATION")?.hod].find((h) => kgpHod(h)) ?? null;
    const stages = new Set([...lines.keys()].filter((s) => !(hod && (s === "CONDUCTOR" || s === "INSULATION"))));
    const routes = htRoutes(item, stages);
    const chain = HT_STAGES.filter((s) => routes.some((r) => r.stage === s));
    // J3: core km ↔ cable km by the order's own net quantities.
    const cableNet = (["FINISH", "ARMOURING", "INNER", "LAYING"] as HtStage[]).map((s) => lines.get(s)?.net ?? 0).find((n) => n > 0) ?? 0;
    const st = new Map<HtStage, St>();
    chain.forEach((s, i) => {
      const l = lines.get(s)!;
      const k = CORE_STAGES.has(s) ? (cableNet > 0 && l.net > 0 ? l.net / cableNet : (cores ?? 1)) : 1;
      st.set(s, { stage: s, net: l.net / k, done: l.done / k, planned: 0, made: [], route: routes.find((r) => r.stage === s) ?? null, prev: i ? chain[i - 1] : null, k });
    });
    const cond = lines.get("CONDUCTOR");
    const group = item.kv !== null && cond ? `${item.kv} kV · ${cond.item} · ${conductorTaped(cond.bom) ? "taping over conductor" : "no taping"}` : null;
    const lotNo = meta.lotNo!;
    const view: HtOrderView = {
      prodOrder: meta.prodOrder, lotNo, party: partyText(inp.party), cable: inp.cable ?? "", kv: item.kv, sqmm: item.sqmm, cores,
      armour: armourKey(armour) ?? material, core: hod ? `Kharagpur (HOD ${hod})` : "Poly Park", routes, outerEnd: null,
    };
    return { meta, lot: lots.get(lotNo)!, inp, item, st, chain, armKey: armourKey(armour), group, kgpCore: !!hod, atPP: null, view };
  });

  // Kharagpur core at Poly Park (Puja 12-Dec-26, ERP STOCK TRANSFER): per core item, core sent less what Poly Park has
  // taped of the open Kharagpur-core orders, at most what Kharagpur insulated and Poly Park has not taped yet; shared
  // out to the orders in lot order. The challan has no order number, so this goes by item.
  if (p.transfers) {
    const lineOf = (o: HtOrderIn, s: HtStage) => o.lines.find((l) => l.stage === s);
    const kgpOrders = p.input.orders.filter((o) => [lineOf(o, "CONDUCTOR")?.hod, lineOf(o, "INSULATION")?.hod].some((h) => kgpHod(h)));
    const left = new Map<string, number>();
    for (const [item, os_] of Map.groupBy(kgpOrders, (o) => lineOf(o, "INSULATION")?.item ?? "")) {
      const ins = os_.reduce((s, o) => s + (lineOf(o, "INSULATION")?.done ?? 0), 0);
      const tap = os_.reduce((s, o) => s + (lineOf(o, "TAPING")?.done ?? 0), 0);
      left.set(item, Math.min(Math.max(0, (p.transfers[item]?.km ?? 0) - tap), Math.max(0, ins - tap)));
    }
    for (const o of os.filter((x) => x.kgpCore)) {
      const item = lineOf(o.inp, "INSULATION")?.item ?? "";
      const pending = Math.max(0, (lineOf(o.inp, "INSULATION")?.done ?? 0) - (lineOf(o.inp, "TAPING")?.done ?? 0));
      const km = Math.min(pending, left.get(item) ?? 0);
      left.set(item, (left.get(item) ?? 0) - km);
      o.atPP = { km, challan: p.transfers[item]?.last ?? null };
      o.view.core += ` · at Poly Park by challan: ${r3(km)} core km`;
    }
  }

  const rows: HtRow[] = [];
  const held: HtHeld[] = [];
  const holdOf = new Map<string, { code: string; text: string }>();
  const holdKey = (o: O, s: HtStage) => `${o.meta.prodOrder}|${s}`;
  const left = (x: St) => Math.max(0, x.net - x.done - x.planned);
  for (const o of os) {
    if (o.view.cores === null) for (const s of o.chain) holdOf.set(holdKey(o, s), { code: HOLD.noData, text: `${HOLD_TEXT[HOLD.noData]} Cores not in the item name.` });
    for (const x of o.st.values()) {
      if (x.route?.hold) holdOf.set(holdKey(o, x.stage), x.route.hold);
      // B1 / I2: lots and the size campaign go by armour size; aluminium armour size comes from the IS (B6).
      else if (x.stage === "ARMOURING" && !o.armKey)
        holdOf.set(holdKey(o, x.stage), o.item.armour?.aluminium ? { code: HOLD.B6, text: `${HOLD_TEXT.B6} IS of the item (B6a): ${isOfItem(o.inp.cable) ?? "not mapped from the item name"}. BOM: ${o.item.armourMaterial ?? "–"}.` } : { code: HOLD.noData, text: `${HOLD_TEXT[HOLD.noData]} Armour size not in the armouring BOM.` });
    }
  }
  const held_ = (o: O, s: HtStage) => holdOf.has(holdKey(o, s));
  /** I2 "coming": armouring balance whose stages before it are not held. */
  const coming = (o: O) => o.chain.slice(0, o.chain.indexOf("ARMOURING")).every((s) => !(left(o.st.get(s)!) > EPS && held_(o, s)));

  const used = new Map<string, number>();
  const mode = new Map<string, HtStage>(); // H2: inner or outer sheath on an extruder that day
  const lastKv = new Map<string, number>(); // E4: Sioplas 4 (KGP) halt per 33 ↔ 11 kV change
  const armSize = new Map<string, string>(); // I2
  const runGroup = new Map<string, string>(); // E5: the run group loaded on a long-run line
  let idle = 0;

  for (let d = 0; d < days; d++) {
    const day = addDays(p.d0, d);
    const cap = (m: string) => 1 - (used.get(`${m}|${d}`) ?? 0);
    const occupy = (m: string, share: number) => used.set(`${m}|${d}`, (used.get(`${m}|${d}`) ?? 0) + share);
    let planned = 0;

    /** J2: what the stage before finished and may be used today (up to yesterday; cured, for Sioplas core), less what
     *  this stage has taken. The first stage has no limit (rod; or core from Kharagpur, taken as available, J4). */
    const usable = (x: St) => x.done + x.made.reduce((s, m) => s + (m.from <= d ? m.q : 0), 0);
    /** Kharagpur core: what is at Poly Park by challan today; the rest from the second plan day (cured, a truck load
     *  and the same-day transfer – recipe hours and drums per truck to confirm). */
    const kgpFeed = (o: O, x: St) => (d >= 1 ? Infinity : o.atPP!.km / x.k - x.planned);
    const feed = (o: O, x: St) => (x.prev ? usable(o.st.get(x.prev)!) - (x.done + x.planned) : o.atPP && x.stage === "TAPING" ? kgpFeed(o, x) : Infinity);
    const feedText = (o: O, x: St, q: number) => {
      if (!x.prev && o.atPP && x.stage === "TAPING") {
        const at = o.atPP.km / x.k - x.planned;
        const ch = o.atPP.challan ? `Core · Kharagpur · challan ${o.atPP.challan.voucher} (${o.atPP.challan.date})` : "Core · Kharagpur · challan";
        const later = "Core · Kharagpur · not at Poly Park yet (curing, truck load to confirm)";
        return q <= at + EPS ? ch : at > EPS ? `${ch} + not at Poly Park yet` : later;
      }
      if (!x.prev) return x.stage === "CONDUCTOR" ? "Aluminium rod · store" : o.kgpCore ? "Core · Kharagpur (E2)" : "–";
      const pv = o.st.get(x.prev)!;
      const stock = pv.done - (x.done + x.planned);
      const last = pv.made.findLast((m) => m.from <= d);
      const cured = last && x.prev === "INSULATION" && CURE_PP.has(last.machine) ? ` · cured ${CURE.polyPark.days} day` : "";
      const made = last ? `${STAGE_LABEL[x.prev]} · ${last.machine} · ${last.day}${cured}` : null;
      if (q <= stock + EPS || !made) return `${STAGE_LABEL[x.prev]} · stock`;
      return stock > EPS ? `${STAGE_LABEL[x.prev]} · stock + ${last!.machine} · ${last!.day}${cured}` : made;
    };
    const put = (o: O, x: St, machine: string, rate: number, qty: number, labels: string[]) => {
      const rc = rate / x.k;
      const q = Math.min(qty, cap(machine) * rc);
      if (q <= EPS) return 0;
      const f = feedText(o, x, q);
      occupy(machine, q / rc);
      x.planned += q;
      x.made.push({ q, from: d + waitDays(x.stage, machine), machine, day });
      rows.push({ d, day, machine, stage: x.stage, prodOrder: o.meta.prodOrder, lotNo: o.meta.lotNo!, party: partyText(o.inp.party), cable: o.inp.cable ?? "", qty: r3(q * x.k), unit: unitOf(x.stage), rate, share: r3(q / rc), feed: f, labels });
      planned += q;
      return q;
    };
    const fixed = (machine: string, share: number, cable: string, label: string) => {
      occupy(machine, share);
      rows.push({ d, day, machine, stage: "INSULATION", prodOrder: "–", lotNo: "–", party: "–", cable, qty: 0, unit: "core km", rate: null, share, feed: "–", labels: [label] });
    };

    // I2: armouring machines keep their armour size while cable of it is ready or coming; else the next lot's size.
    for (const m of ARM_ORDER) {
      const pool = os.filter((o) => {
        const x = o.st.get("ARMOURING");
        if (!x || held_(o, "ARMOURING") || left(x) <= EPS || !o.armKey) return false;
        const ch = x.route!.choices.map((c) => c.machine);
        const i = ch.indexOf(m);
        return i >= 0 && ch.slice(0, i).every((e) => cap(e) <= EPS); // J1: a later choice only when the earlier is full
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

    // E5: each long-run line keeps its run group while that group has ready core; then the next group with ready core –
    // the same kV first (E5a), then lot order (E5f, K4) – with a change of half a day (E5e). Never idle waiting (E5g).
    for (const line of LONG_LINES) {
      const mine = os.filter((o) => {
        const x = o.st.get("INSULATION");
        return !!x && !!o.group && x.route?.choices[0]?.machine === line && !held_(o, "INSULATION") && Math.min(left(x), feed(o, x)) > EPS;
      });
      const cur = runGroup.get(line);
      if (cur && mine.some((o) => o.group === cur)) continue;
      const kv = cur ? cur.split(" · ")[0] : null;
      const next = mine.find((o) => kv && o.group!.startsWith(`${kv} ·`)) ?? mine[0];
      if (!next) continue;
      if (cur) fixed(line, Math.min(LONG.changeDays, cap(line)), `${cur} → ${next.group}`, LONG.changeToConfirm.includes(line) ? "Run change ½ day (E5e) · change time to confirm (K3)" : "Run change ½ day (E5e)");
      runGroup.set(line, next.group!);
    }

    // Every other stage: order by order in lot order, each on its first machine with room (J1).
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
          if (EXTRUDER_STAGES.has(s) && mode.has(`${c.machine}|${d}`) && mode.get(`${c.machine}|${d}`) !== s) continue; // H2
          if (c.machine === "MST-1" && !MST1_FIRST(x.route) && mst1FirstOpen) continue; // D9: other ≥ 300 sq mm only when MST-1 is free
          if (LONG_LINES.has(c.machine) && runGroup.get(c.machine) !== o.group) break; // E5d: no run is broken; the job waits
          const labels: string[] = [];
          if (KGP_LINES.has(c.machine)) labels.push("Kharagpur line · K2 to confirm");
          if (s === "INSULATION" && CURE_KGP.has(c.machine)) labels.push("Kharagpur curing (recipe hours) and truck load to confirm – taping fed next day meanwhile");
          if (s === "INSULATION" && CURE_PP.has(c.machine)) labels.push(`Curing ${CURE.polyPark.days} day before taping`);
          if (c.machine === KV_HALT && o.item.kv !== null) {
            const was = lastKv.get(c.machine);
            if (was !== undefined && was !== o.item.kv) {
              if (cap(c.machine) < 1 - EPS) continue; // already running the other voltage today
              fixed(c.machine, 1, `${was} kV → ${o.item.kv} kV`, "Halt · kV change (E4)");
              lastKv.set(c.machine, o.item.kv);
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

  // What is left: the stage's own hold, else the hold it waits for, else not finished in the window.
  for (const o of os) {
    const fin = o.st.get("FINISH");
    if (fin && left(fin) <= 1e-3) o.view.outerEnd = rows.findLast((r) => r.prodOrder === o.meta.prodOrder && r.stage === "FINISH")?.day ?? null;
    for (const s of o.chain) {
      const x = o.st.get(s)!;
      const rest = left(x);
      if (rest <= 1e-3) continue;
      const own = holdOf.get(holdKey(o, s)) ?? holdOf.get(`${holdKey(o, s)}|later`);
      const up = o.chain.slice(0, o.chain.indexOf(s)).find((u) => holdOf.has(holdKey(o, u)) && left(o.st.get(u)!) > 1e-3);
      const why = own ?? (up ? { code: holdOf.get(holdKey(o, up))!.code, text: `Waits for ${STAGE_LABEL[up]}: ${holdOf.get(holdKey(o, up))!.text}` } : { code: "–", text: `Not finished within ${days} days.` });
      held.push({ prodOrder: o.meta.prodOrder, lotNo: o.meta.lotNo!, party: partyText(o.inp.party), cable: o.inp.cable ?? "", stage: s, left: r3(rest * x.k), unit: unitOf(s), code: why.code, text: why.text });
    }
  }
  return { d0: p.d0, days, pulledAt: p.input.pulledAt, lots: [...new Set(os.map((o) => o.meta.lotNo!))], rows, held, orders: os.map((o) => o.view), notPlanned };
}
