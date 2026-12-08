// The inspection offer to raise today, per client contract. A call is raised every day for an inspection some days out
// (the call lead), so an offer can carry what is in stock on the contract's open MCs now plus what Club & Run expects ready
// by the inspection day. A contract worth at least the part-offer value may be offered in part (part inspection scheme);
// a smaller one only when every open line can be offered in full. Both numbers are settings (OFFER_RULES_KEY), changed on
// the Offers page; the defaults below apply only until someone saves them.
import type { PvTiming } from "./pv-timing.ts";
import { chainOf, type Chain, type ContractLine, type PlantOrder } from "./status.ts";

/** A person's call on one contract line: "yes" part offer acceptable, "no" not acceptable; "auto" (no choice saved) = by order value. */
export type PartChoice = "auto" | "yes" | "no";
export const PART_CHOICE_LABEL: Record<PartChoice, string> = { auto: "As per order value", yes: "Part offer acceptable", no: "Part offer not acceptable" };
export const isPartChoice = (s: string): s is PartChoice => s in PART_CHOICE_LABEL;

export type OfferRules = { callLeadDays: number; partOfferMinValue: number };
export const OFFER_RULES_KEY = "offer_plan_rules";
export const DEFAULT_OFFER_RULES: OfferRules = { callLeadDays: 7, partOfferMinValue: 1e7 }; // 7 days, ₹1 Cr

/** ₹ as read on a contract: "₹1 Cr", "₹75 lakh". */
export const rupees = (v: number) => (v >= 1e7 ? `₹${+(v / 1e7).toFixed(2)} Cr` : `₹${+(v / 1e5).toFixed(2)} lakh`);

/** The saved setting, or the defaults for any part missing or not a sensible number. */
export function offerRulesFrom(value: unknown): OfferRules {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const n = (x: unknown, ok: (n: number) => boolean, d: number) => (typeof x === "number" && Number.isFinite(x) && ok(x) ? x : d);
  return {
    callLeadDays: n(v.callLeadDays, (x) => Number.isInteger(x) && x >= 0 && x <= 60, DEFAULT_OFFER_RULES.callLeadDays),
    partOfferMinValue: n(v.partOfferMinValue, (x) => x >= 0, DEFAULT_OFFER_RULES.partOfferMinValue),
  };
}
const DAY = 86_400_000;
const EPS = 0.001;

export type PlanLine = ContractLine & { rate: number | null };
export type McStock = { mcNo: string; slno: number; contractNo: string | null; itemCode: string; qty: number; qtyOffered: number; qtyBilled: number; stock: number };

export const OFFER_VERDICT = ["Raise full offer", "Raise part offer", "Hold: PV better later", "Wait: full qty needed", "Nothing ready"] as const;
export type OfferVerdict = (typeof OFFER_VERDICT)[number];

export type LineOffer = {
  contractNo: string;
  slno: number;
  itemCode: string;
  item: string;
  um: string | null;
  rate: number | null;
  mcNos: string[];
  toOffer: number;
  fromStock: number;
  fromProduction: number;
  offer: number;
  short: number;
  /** Production orders with work left that Club & Run has no ready date for: not counted. */
  noReadyDate: string[];
  /** Every production order recorded against the line (ERP link), and whether its km left counts in this offer. */
  prodOrders: ProdOrderUse[];
  /** Saved choice for this line, whether a part offer of it may go, and the qty proposed after that. */
  partChoice: PartChoice;
  partOk: boolean;
  offerNow: number;
  /** Variable-price line whose PV is fixed by the offer date: the favourable offer date from the provisional/circular index. */
  pv: PvTiming | null;
  /** Proposed offer date: when the qty this line may go with is in stock or ready by the inspection after it (part
   * allowed: the first date any is; full only: the date all of it is), moved to the favourable PV date when that is
   * later. Null when stock and the plan's ready dates never cover it. */
  offerOn: string | null;
  /** Qty that can be offered on the proposed date. */
  qtyOn: number;
  /** First date any qty can be offered, and the date the whole qty can; null when the plan does not get there. */
  firstDate: string | null;
  fullDate: string | null;
  /** Qty offerable by offer date: stock now plus production whose ready date is within the call lead after the date. */
  steps: { date: string; qty: number }[];
  /** A request to offer this item, entered in the SFG dashboard in the last week or for a later day. */
  requested: string | null;
};

export type ProdOrderUse = { prodOrder: string; stage: string | null; kmLeft: number | null; readyOn: string | null; counted: boolean; why: string };

export type ContractOffer = {
  contractNo: string;
  party: string | null;
  owner: string | null;
  poNo: string | null;
  value: number;
  partAllowed: boolean;
  verdict: OfferVerdict;
  /** Today when something goes today (later when PV says hold); else the earliest proposed date of its lines. */
  offerOn: string | null;
  toOffer: number;
  fromStock: number;
  fromProduction: number;
  offer: number;
  offerValue: number;
  short: number;
  lines: LineOffer[];
};

/**
 * Stock on an MC not yet offered: MC stock still holds what was offered but not billed (offered, inspected, DI'd), so
 * that is taken off first.
 */
/**
 * Qty already offered for inspection on a contract line. The contract's own count can lag (S426Y-00221: 0 on the contract
 * while its MC shows 300 offered and inspected), so the most of the contract's offered, inspected, DI and billed counts and
 * the offered qty on its MCs is taken.
 */
export function offeredSoFar(line: Pick<ContractLine, "contractNo" | "itemCode" | "qtyOffered" | "qtyInspected" | "qtyDi" | "qtyBilled">, mcs: Pick<McStock, "contractNo" | "itemCode" | "qtyOffered">[]) {
  const viaMc = mcs.filter((m) => m.contractNo === line.contractNo && m.itemCode === line.itemCode).reduce((a, m) => a + m.qtyOffered, 0);
  return Math.max(line.qtyOffered, line.qtyInspected, line.qtyDi, line.qtyBilled, viaMc);
}

const day = (d: Date) => d.toISOString().slice(0, 10);
/** Qty offerable on a date, from a line's steps. */
export const qtyAt = (steps: { date: string; qty: number }[], date: string | null) => (date ? (steps.filter((s) => s.date <= date).at(-1)?.qty ?? 0) : 0);

export const freeStock = (m: McStock) => Math.max(0, m.stock - Math.max(0, m.qtyOffered - m.qtyBilled));

export function lineOffer(line: PlanLine, chain: Chain, mcs: McStock[], plant: Map<string, PlantOrder>, eta: Map<string, Date | null>, today: Date, rules: OfferRules = DEFAULT_OFFER_RULES): LineOffer {
  const toOffer = Math.max(0, line.qtyOrdered - offeredSoFar(line, mcs));
  const mine = mcs.filter((m) => m.contractNo === line.contractNo && m.itemCode === line.itemCode && m.qty - m.qtyOffered > EPS);
  const stock = mine.reduce((a, m) => a + freeStock(m), 0);
  const fromStock = Math.min(toOffer, stock);

  // Plant km left only counts where the item is sold by the km.
  const inspectionDay = new Date(today.getTime() + rules.callLeadDays * DAY);
  const working = chain.prodOrders.map((p) => plant.get(p.prodOrder)).filter((o): o is PlantOrder => !!o && o.kmLeft > EPS);
  const byKm = (line.um ?? "KM").toUpperCase() === "KM";
  const ready = byKm ? working.filter((o) => { const d = eta.get(o.prodOrder); return !!d && d <= inspectionDay; }).reduce((a, o) => a + o.kmLeft, 0) : 0;
  const fromProduction = Math.min(toOffer - fromStock, ready);
  const offer = fromStock + fromProduction;

  // Offer dates ahead: today, then each day a production order's ready date comes within the call lead.
  const lead = rules.callLeadDays * DAY;
  const ahead = byKm
    ? working.flatMap((o) => { const d = eta.get(o.prodOrder); return d ? [{ t: Math.max(today.getTime(), d.getTime() - lead), km: o.kmLeft }] : []; })
    : [];
  const times = [...new Set([today.getTime(), ...ahead.map((a) => a.t)])].sort((a, b) => a - b);
  const steps = times.map((t) => ({ date: day(new Date(t)), qty: Math.min(toOffer, stock + ahead.filter((a) => a.t <= t).reduce((x, a) => x + a.km, 0)) }));
  const firstDate = steps.find((s) => s.qty > EPS)?.date ?? null;
  const fullDate = steps.find((s) => s.qty >= toOffer - EPS)?.date ?? null;

  const fresh = new Date(today.getTime() - rules.callLeadDays * DAY);
  const mcNos = new Set(chain.mcs.map((m) => m.mcNo));
  const req = chain.requests.filter((r) => mcNos.has(r.mcNo) && r.proposeDate && r.proposeDate >= fresh).sort((a, b) => a.proposeDate!.getTime() - b.proposeDate!.getTime())[0];
  return {
    contractNo: line.contractNo,
    slno: line.slno,
    itemCode: line.itemCode,
    item: line.itemName ?? line.itemCode,
    um: line.um,
    rate: line.rate,
    mcNos: [...new Set(mine.map((m) => m.mcNo))].sort(),
    toOffer,
    fromStock,
    fromProduction,
    offer,
    partChoice: "auto",
    partOk: true,
    offerNow: offer,
    pv: null,
    offerOn: firstDate,
    qtyOn: qtyAt(steps, firstDate),
    firstDate,
    fullDate,
    steps,
    short: Math.max(0, toOffer - offer),
    noReadyDate: working.filter((o) => !eta.get(o.prodOrder)).map((o) => o.prodOrder),
    prodOrders: chain.prodOrders.map((p): ProdOrderUse => {
      const o = plant.get(p.prodOrder);
      const d = eta.get(p.prodOrder) ?? null;
      const readyOn = d ? d.toISOString().slice(0, 10) : null;
      const base = { prodOrder: p.prodOrder, stage: o?.stage ?? null, kmLeft: o ? o.kmLeft : null, readyOn };
      if (!o) return { ...base, counted: false, why: "Not in this plant's plan" };
      if (o.kmLeft <= EPS) return { ...base, counted: false, why: "All stages done: in stock if not yet offered" };
      if (!byKm) return { ...base, counted: false, why: `Sold by ${line.um}, not km` };
      if (!d) return { ...base, counted: false, why: "No ready date from Club & Run" };
      if (d > inspectionDay) return { ...base, counted: false, why: "Ready after the inspection day" };
      return { ...base, counted: true, why: "Ready by the inspection day" };
    }),
    requested: req ? `${req.qty} for ${req.proposeDate!.toISOString().slice(0, 10)}` : null,
  };
}

/**
 * One proposal per contract with something left to offer. A line's own choice wins: "yes" offers what is ready, "no" only
 * its full qty. Lines left to the order value follow the contract: at or over the part-offer value, what is ready; under it,
 * nothing until every such line can go in full.
 */
export function offerPlan(lines: PlanLine[], chain: Chain, mcs: McStock[], plant: Map<string, PlantOrder>, eta: Map<string, Date | null>, today: Date, rules: OfferRules = DEFAULT_OFFER_RULES, choices: Map<string, PartChoice> = new Map(), pvAt: (lineId: string, from: Date) => PvTiming | null = () => null): ContractOffer[] {
  const todayDay = today.toISOString().slice(0, 10);
  const byContract = new Map<string, PlanLine[]>();
  for (const l of lines) byContract.set(l.contractNo, [...(byContract.get(l.contractNo) ?? []), l]);
  const out: ContractOffer[] = [];
  for (const [contractNo, all] of byContract) {
    const open = all.filter((l) => l.qtyOrdered - offeredSoFar(l, mcs) > EPS);
    if (!open.length) continue;
    const value = all.reduce((a, l) => a + (l.rate ?? 0) * l.qtyOrdered, 0);
    const partAllowed = value >= rules.partOfferMinValue;
    const raw = open.map((l) => ({ ...lineOffer(l, chainOf(l, chain), mcs, plant, eta, today, rules), partChoice: choices.get(`${l.contractNo}_${l.slno}`) ?? ("auto" as PartChoice) }));
    const autos = raw.filter((l) => l.partChoice === "auto");
    const autoFull = autos.every((l) => l.short <= EPS);
    // Under the part-offer value, lines left to the order value go together: on the day the last of them is full.
    const togetherOn = autos.every((l) => l.fullDate) ? autos.map((l) => l.fullDate!).sort().at(-1) ?? null : null;
    const ls = raw.map((l) => {
      const partOk = l.partChoice === "yes" || (l.partChoice === "auto" && partAllowed);
      const goes = l.short <= EPS ? (l.partChoice !== "auto" || partAllowed || autoFull) : partOk;
      const proposed = partOk ? l.firstDate : l.partChoice === "no" ? l.fullDate : togetherOn;
      const t = proposed ? pvAt(`${l.contractNo}_${l.slno}`, new Date(`${proposed}T00:00:00Z`)) : null;
      const offerOn = proposed && t && t.bestDate > proposed ? t.bestDate : proposed;
      return { ...l, partOk, offerNow: goes ? l.offer : 0, pv: t, offerOn, qtyOn: qtyAt(l.steps, offerOn) };
    });
    const sum = (k: "toOffer" | "fromStock" | "fromProduction" | "offer" | "offerNow" | "short") => ls.reduce((a, l) => a + l[k], 0);
    const offer = sum("offerNow");
    const full = ls.every((l) => l.short <= EPS);
    const going = ls.filter((l) => l.offerNow > EPS);
    const hold = going.length > 0 && going.every((l) => !!l.offerOn && l.offerOn > todayDay);
    const verdict: OfferVerdict = offer <= EPS ? (sum("offer") > EPS ? "Wait: full qty needed" : "Nothing ready") : hold ? "Hold: PV better later" : full ? "Raise full offer" : "Raise part offer";
    const head = all[0];
    out.push({
      contractNo,
      party: head.party,
      owner: head.owner,
      poNo: head.poNo,
      value,
      partAllowed,
      verdict,
      offerOn: hold ? going.map((l) => l.offerOn!).sort()[0] : offer > EPS ? todayDay : (ls.map((l) => l.offerOn).filter((d): d is string => !!d).sort()[0] ?? null),
      toOffer: sum("toOffer"),
      fromStock: sum("fromStock"),
      fromProduction: sum("fromProduction"),
      offer,
      offerValue: ls.reduce((a, l) => a + (l.rate ?? 0) * l.offerNow, 0),
      short: sum("short"),
      lines: ls,
    });
  }
  return out.sort((a, b) => OFFER_VERDICT.indexOf(a.verdict) - OFFER_VERDICT.indexOf(b.verdict) || b.offerValue - a.offerValue);
}
