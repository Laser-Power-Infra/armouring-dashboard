// Delivery location per production order (MD R5/R6): every open production order in the ERP copy, both plants. Server only.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { plantToday } from "../club/load.ts";
import { partyOrProject } from "./offer-plan.ts";
import { DELIVERY_RULES_KEY, deliveryRulesFrom, deliveryState } from "./delivery.ts";

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
type Db = Pick<PrismaClient, "salesProdOrder" | "salesContractLine" | "prodOrderDelivery" | "setting">;

/** The order-chain job: production orders seen for the first time get today as their issue date. */
export async function recordNewProdOrders(db: Pick<PrismaClient, "salesProdOrder" | "prodOrderDelivery">) {
  const today = plantToday();
  const pos = await db.salesProdOrder.findMany({ select: { prodOrder: true }, distinct: ["prodOrder"] });
  const r = await db.prodOrderDelivery.createMany({ data: pos.map((p) => ({ prodOrder: p.prodOrder, issuedOn: new Date(`${today}T00:00:00Z`) })), skipDuplicates: true });
  return r.count;
}

export async function loadDelivery(db: Db) {
  const today = plantToday();
  const [pos, saved, recs] = await Promise.all([
    db.salesProdOrder.findMany({ select: { prodOrder: true, mcNo: true, contractNo: true, fgItemCode: true } }),
    db.setting.findUnique({ where: { key: DELIVERY_RULES_KEY } }),
    db.prodOrderDelivery.findMany(),
  ]);
  const rules = deliveryRulesFrom(saved?.value);
  const contractNos = [...new Set(pos.map((p) => p.contractNo).filter(Boolean))];
  const lines = await db.salesContractLine.findMany({ where: { contractNo: { in: contractNos } }, select: { contractNo: true, itemCode: true, itemName: true, party: true, poNo: true, owner: true, deliveryTerms: true } });
  const head = new Map(lines.map((l) => [l.contractNo, l]));
  const itemName = new Map(lines.map((l) => [`${l.contractNo}|${l.itemCode}`, l.itemName]));
  const recOf = new Map(recs.map((r) => [r.prodOrder, r]));
  const byPo = new Map<string, typeof pos>();
  for (const p of pos) byPo.set(p.prodOrder, [...(byPo.get(p.prodOrder) ?? []), p]);
  const rows = [...byPo].map(([prodOrder, ps]) => {
    const rec = recOf.get(prodOrder);
    // Not yet stamped by the job: first seen now.
    const issuedOn = rec ? ymd(rec.issuedOn) : today;
    const h = head.get(ps.find((p) => p.contractNo)?.contractNo ?? "");
    const s = deliveryState({ location: rec?.location ?? null, notKnown: rec?.notKnown ?? false, issuedOn }, today, rules);
    return {
      prodOrder,
      party: h ? partyOrProject(h.party, h.poNo) : null,
      accountHolder: h?.owner ?? null,
      contracts: [...new Set(ps.map((p) => p.contractNo).filter(Boolean))],
      mcs: [...new Set(ps.map((p) => p.mcNo))],
      items: [...new Set(ps.map((p) => itemName.get(`${p.contractNo}|${p.fgItemCode}`) ?? p.fgItemCode))],
      deliveryTerms: h?.deliveryTerms ?? null,
      issuedOn,
      location: rec?.location ?? null,
      notKnown: rec?.notKnown ?? false,
      expectedDiDate: ymd(rec?.expectedDiDate),
      updatedBy: rec?.updatedBy ?? null,
      updatedAt: rec?.updatedAt ?? null,
      ...s,
    };
  });
  const pending = rows.filter((r) => r.state === "Pending" || r.state === "Overdue");
  return { rows, rules, today, pending: pending.length, overdue: rows.filter((r) => r.state === "Overdue").length };
}
