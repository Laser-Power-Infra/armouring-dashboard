// The inspection offer to raise today, per client contract. A call is raised every day for an inspection 7 days out, so an
// offer can carry what is in stock on the contract's open MCs now plus what Club & Run expects ready by the inspection day.
// A contract worth ₹1 Cr or more may be offered in part (part inspection scheme); a smaller one only when every open line
// can be offered in full.
import { chainOf, type Chain, type ContractLine, type PlantOrder } from "./status.ts";

export const CALL_LEAD_DAYS = 7;
export const PART_OFFER_MIN_VALUE = 1e7; // ₹1 Cr
const DAY = 86_400_000;
const EPS = 0.001;

export type PlanLine = ContractLine & { rate: number | null };
export type McStock = { mcNo: string; slno: number; contractNo: string | null; itemCode: string; qty: number; qtyOffered: number; qtyBilled: number; stock: number };

export const OFFER_VERDICT = ["Raise full offer", "Raise part offer", "Wait: full qty needed", "Nothing ready"] as const;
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
  /** A request to offer this item, entered in the SFG dashboard in the last week or for a later day. */
  requested: string | null;
};

export type ContractOffer = {
  contractNo: string;
  party: string | null;
  owner: string | null;
  poNo: string | null;
  value: number;
  partAllowed: boolean;
  verdict: OfferVerdict;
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
export const freeStock = (m: McStock) => Math.max(0, m.stock - Math.max(0, m.qtyOffered - m.qtyBilled));

export function lineOffer(line: PlanLine, chain: Chain, mcs: McStock[], plant: Map<string, PlantOrder>, eta: Map<string, Date | null>, today: Date): LineOffer {
  const toOffer = Math.max(0, line.qtyOrdered - line.qtyOffered);
  const mine = mcs.filter((m) => m.contractNo === line.contractNo && m.itemCode === line.itemCode && m.qty - m.qtyOffered > EPS);
  const stock = mine.reduce((a, m) => a + freeStock(m), 0);
  const fromStock = Math.min(toOffer, stock);

  // Plant km left only counts where the item is sold by the km.
  const inspectionDay = new Date(today.getTime() + CALL_LEAD_DAYS * DAY);
  const working = chain.prodOrders.map((p) => plant.get(p.prodOrder)).filter((o): o is PlantOrder => !!o && o.kmLeft > EPS);
  const byKm = (line.um ?? "KM").toUpperCase() === "KM";
  const ready = byKm ? working.filter((o) => { const d = eta.get(o.prodOrder); return !!d && d <= inspectionDay; }).reduce((a, o) => a + o.kmLeft, 0) : 0;
  const fromProduction = Math.min(toOffer - fromStock, ready);
  const offer = fromStock + fromProduction;

  const fresh = new Date(today.getTime() - CALL_LEAD_DAYS * DAY);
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
    short: Math.max(0, toOffer - offer),
    noReadyDate: working.filter((o) => !eta.get(o.prodOrder)).map((o) => o.prodOrder),
    requested: req ? `${req.qty} for ${req.proposeDate!.toISOString().slice(0, 10)}` : null,
  };
}

/** One proposal per contract with something left to offer. */
export function offerPlan(lines: PlanLine[], chain: Chain, mcs: McStock[], plant: Map<string, PlantOrder>, eta: Map<string, Date | null>, today: Date): ContractOffer[] {
  const byContract = new Map<string, PlanLine[]>();
  for (const l of lines) byContract.set(l.contractNo, [...(byContract.get(l.contractNo) ?? []), l]);
  const out: ContractOffer[] = [];
  for (const [contractNo, all] of byContract) {
    const open = all.filter((l) => l.qtyOrdered - l.qtyOffered > EPS);
    if (!open.length) continue;
    const ls = open.map((l) => lineOffer(l, chainOf(l, chain), mcs, plant, eta, today));
    const value = all.reduce((a, l) => a + (l.rate ?? 0) * l.qtyOrdered, 0);
    const partAllowed = value >= PART_OFFER_MIN_VALUE;
    const sum = (k: "toOffer" | "fromStock" | "fromProduction" | "offer" | "short") => ls.reduce((a, l) => a + l[k], 0);
    const offer = sum("offer");
    const full = ls.every((l) => l.short <= EPS);
    const verdict: OfferVerdict = offer <= EPS ? "Nothing ready" : full ? "Raise full offer" : partAllowed ? "Raise part offer" : "Wait: full qty needed";
    const head = all[0];
    out.push({
      contractNo,
      party: head.party,
      owner: head.owner,
      poNo: head.poNo,
      value,
      partAllowed,
      verdict,
      toOffer: sum("toOffer"),
      fromStock: sum("fromStock"),
      fromProduction: sum("fromProduction"),
      offer,
      offerValue: ls.reduce((a, l) => a + (l.rate ?? 0) * l.offer, 0),
      short: sum("short"),
      lines: ls,
    });
  }
  return out.sort((a, b) => OFFER_VERDICT.indexOf(a.verdict) - OFFER_VERDICT.indexOf(b.verdict) || b.offerValue - a.offerValue);
}
