"use server";

import { changed } from "@/lib/cached";
import { NO_PERMISSION } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { factoryMe, type FactoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { isInspectionChoice, isPartChoice, OFFER_RULES_KEY, offerRulesFrom, OWNER_WHATSAPP_KEY, PART_CHOICE_LABEL, whatsappFrom } from "@/lib/sales/offer-plan";
import { plantToday } from "@/lib/club/load";

/** One change made on this page, for the usage log (/admin/usage). */
const logEdit = async (me: FactoryMe, what: string, field: string, old: unknown, value: unknown) =>
  logUsage(me, { kind: "edit", screen: `/${await actionPlant()}/factory/offers`, what, field, old, new: value });

/** Saves the offer rules (settings: the admin only, edit.settings). Lakh are entered; ₹ are stored. Logged with the old and new values. */
export async function saveOfferRules(f: { callLeadDays: string; partOfferMinLakh: string; mondayToSaturday: boolean }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change the offer rules.";
  if (!me.may("edit.settings")) return NO_PERMISSION("edit.settings");
  const days = Number(f.callLeadDays);
  const lakh = Number(f.partOfferMinLakh);
  if (!Number.isInteger(days) || days < 0 || days > 60) return "Days ahead must be a whole number from 0 to 60.";
  if (!Number.isFinite(lakh) || lakh < 0) return "The part-offer value must be a number of lakh, 0 or more.";
  const value = { callLeadDays: days, partOfferMinValue: Math.round(lakh * 1e5), mondayToSaturday: f.mondayToSaturday === true };
  const db = await actionDb();
  const old = offerRulesFrom((await db.setting.findUnique({ where: { key: OFFER_RULES_KEY } }))?.value);
  await db.$transaction([
    db.setting.upsert({
      where: { key: OFFER_RULES_KEY },
      create: { key: OFFER_RULES_KEY, value, description: "Inspection offers to raise: call lead days, the order value (₹) from which a part offer may be raised, and whether a Monday offer is raised the Saturday before", updatedBy: me.email },
      update: { value, updatedBy: me.email },
    }),
    db.factoryChange.create({ data: { by: me.email, tbl: "setting", key: OFFER_RULES_KEY, action: "edit", detail: { old, new: value } } }),
  ]);
  await logEdit(me, `setting:${OFFER_RULES_KEY}`, "value", old, value);
  changed();
  return null;
}

/** Part offer acceptable or not for one contract line (needs the "offers" right); "auto" clears it back to the order-value rule. Logged. */
export async function setPartChoice(contractNo: string, slno: number, choice: string): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.can("offers")) return NO_RIGHT("offers");
  if (!isPartChoice(choice)) return "Choose one of the options.";
  if (typeof contractNo !== "string" || !contractNo || !Number.isInteger(slno)) return "Unknown contract line.";
  const db = await actionDb();
  const line = await db.salesContractLine.findUnique({ where: { contractNo_slno: { contractNo, slno } }, select: { slno: true } });
  if (!line) return `${contractNo} / ${slno} is not a contract line.`;
  const key = { contractNo_slno: { contractNo, slno } };
  const old = (await db.offerPartChoice.findUnique({ where: key }))?.choice ?? "auto";
  if (old === choice) return null;
  const log = db.factoryChange.create({
    data: { by: me.email, tbl: "offer_part_choice", key: `${contractNo}_${slno}`, action: choice === "auto" ? "remove" : old === "auto" ? "add" : "edit", detail: { old, new: choice, label: PART_CHOICE_LABEL[choice] } },
  });
  await db.$transaction(
    choice === "auto"
      ? [db.offerPartChoice.delete({ where: key }), log]
      : [db.offerPartChoice.upsert({ where: key, create: { contractNo, slno, choice, setBy: me.email }, update: { choice, setBy: me.email, setAt: new Date() } }), log],
  );
  await logEdit(me, `offer_part_choice:${contractNo}_${slno}`, "choice", old, choice);
  changed();
  return null;
}

async function lineExists(contractNo: string, slno: number) {
  if (typeof contractNo !== "string" || !contractNo || !Number.isInteger(slno)) return null;
  const db = await actionDb();
  return (await db.salesContractLine.findUnique({ where: { contractNo_slno: { contractNo, slno } }, select: { itemCode: true, qtyOrdered: true } })) ? db : null;
}

/** Inspection required (default) or waived for one contract line (needs the "offers" right). Logged. */
export async function setInspection(contractNo: string, slno: number, choice: string): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.can("offers")) return NO_RIGHT("offers");
  if (!isInspectionChoice(choice)) return "Choose one of the options.";
  const db = await lineExists(contractNo, slno);
  if (!db) return `${contractNo} / ${slno} is not a contract line.`;
  const key = { contractNo_slno: { contractNo, slno } };
  const old = (await db.offerLineInspection.findUnique({ where: key })) ? "waived" : "required";
  if (old === choice) return null;
  const log = db.factoryChange.create({ data: { by: me.email, tbl: "offer_line_inspection", key: `${contractNo}_${slno}`, action: choice === "waived" ? "add" : "remove", detail: { old, new: choice } } });
  await db.$transaction(choice === "waived" ? [db.offerLineInspection.create({ data: { contractNo, slno, inspection: "waived", setBy: me.email } }), log] : [db.offerLineInspection.delete({ where: key }), log]);
  await logEdit(me, `offer_line_inspection:${contractNo}_${slno}`, "inspection", old, choice);
  changed();
  return null;
}

const STOCK_FROM = ["own", "same item", "same client", "production"] as const;

/**
 * Raises an inspection offer from the app for one contract line (needs the "offers" right). The ERP is not written: the
 * entry counts against the line until an ERP copy taken after it shows the offer. Logged.
 */
export async function raiseOffer(f: { contractNo: string; slno: number; mcNo: string; qty: string; offerDate: string; stockFrom: string; note: string }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to raise an offer.";
  if (!me.can("offers")) return NO_RIGHT("offers");
  const db = await lineExists(f.contractNo, Number(f.slno));
  if (!db) return `${f.contractNo} / ${f.slno} is not a contract line.`;
  const qty = Number(f.qty);
  if (!Number.isFinite(qty) || qty <= 0) return "Give the qty to offer.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.offerDate) || f.offerDate < plantToday()) return "The offer date must be today or later.";
  if (!(STOCK_FROM as readonly string[]).includes(f.stockFrom)) return "Choose where the stock comes from.";
  const note = String(f.note ?? "").trim().slice(0, 300) || null;
  const line = (await db.salesContractLine.findUnique({ where: { contractNo_slno: { contractNo: f.contractNo, slno: Number(f.slno) } }, select: { itemCode: true, qtyOrdered: true } }))!;
  if (qty > line.qtyOrdered + 0.001) return `The qty is more than the ${line.qtyOrdered} ordered on this line.`;
  const detail = { contractNo: f.contractNo, slno: Number(f.slno), mcNo: f.mcNo, qty, offerDate: f.offerDate, stockFrom: f.stockFrom, note };
  const id = await db.$transaction(async (tx) => {
    const e = await tx.offerEntry.create({ data: { contractNo: f.contractNo, slno: Number(f.slno), mcNo: String(f.mcNo ?? "").trim() || null, itemCode: line.itemCode, qty, offerDate: new Date(`${f.offerDate}T00:00:00Z`), stockFrom: f.stockFrom, note, raisedBy: me.email } });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "offer_entry", key: String(e.id), action: "add", detail } });
    return e.id;
  });
  await logEdit(me, `offer_entry:${id}`, "raised", null, detail);
  changed();
  return null;
}

/** Cancels an offer raised here (the person who raised it, or anyone with the "offers" right). Kept, marked cancelled, logged. */
export async function cancelOffer(id: number): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.can("offers")) return NO_RIGHT("offers");
  if (!Number.isInteger(id)) return "Unknown offer.";
  const db = await actionDb();
  const e = await db.offerEntry.findUnique({ where: { id } });
  if (!e || e.cancelledAt) return "This offer is not open.";
  await db.$transaction([
    db.offerEntry.update({ where: { id }, data: { cancelledAt: new Date(), cancelledBy: me.email } }),
    db.factoryChange.create({ data: { by: me.email, tbl: "offer_entry", key: String(id), action: "remove", detail: { contractNo: e.contractNo, slno: e.slno, qty: e.qty } } }),
  ]);
  await logEdit(me, `offer_entry:${id}`, "cancelled", { contractNo: e.contractNo, slno: e.slno, qty: e.qty }, "cancelled");
  changed();
  return null;
}

/** Part offer acceptable or not for every open line of a contract at once (needs the "offers" right). Logged per line. */
export async function setContractPartChoice(contractNo: string, slnos: number[], choice: string): Promise<string | null> {
  if (!Array.isArray(slnos) || !slnos.length) return "No open line on this contract.";
  for (const slno of slnos) {
    const e = await setPartChoice(contractNo, slno, choice);
    if (e) return e;
  }
  return null;
}

/** Account holders' WhatsApp nos. (settings: the admin only, edit.settings). Digits with the country code, e.g. 919800000000; blank clears. Logged. */
export async function saveWhatsAppNumbers(numbers: Record<string, string>): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.may("edit.settings")) return NO_PERMISSION("edit.settings");
  if (!numbers || typeof numbers !== "object") return "Nothing to save.";
  const value: Record<string, string> = {};
  for (const [owner, raw] of Object.entries(numbers)) {
    const n = String(raw ?? "").replace(/[\s+\-()]/g, "");
    if (!n) continue;
    if (!/^\d{10,15}$/.test(n)) return `${owner}: enter the WhatsApp no. as digits with the country code, e.g. 91 and the 10-digit mobile no.`;
    value[owner] = n.length === 10 ? `91${n}` : n;
  }
  const db = await actionDb();
  const old = whatsappFrom((await db.setting.findUnique({ where: { key: OWNER_WHATSAPP_KEY } }))?.value);
  await db.$transaction([
    db.setting.upsert({
      where: { key: OWNER_WHATSAPP_KEY },
      create: { key: OWNER_WHATSAPP_KEY, value, description: "Marketing account holder → WhatsApp no., for offers not ready by their inspection date", updatedBy: me.email },
      update: { value, updatedBy: me.email },
    }),
    db.factoryChange.create({ data: { by: me.email, tbl: "setting", key: OWNER_WHATSAPP_KEY, action: "edit", detail: { old, new: value } } }),
  ]);
  await logEdit(me, `setting:${OWNER_WHATSAPP_KEY}`, "value", old, value);
  changed();
  return null;
}
