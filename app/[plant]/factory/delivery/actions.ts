"use server";

import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { DELIVERY_RULES_KEY, deliveryRulesFrom } from "@/lib/sales/delivery";

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/**
 * The delivery location of a production order (MD R5), or "Not known yet" with the expected DI date. Needs the "delivery"
 * right. Logged with the old and new values. Kept in the main database with the ERP copy, for both plants.
 */
export async function saveDelivery(f: { prodOrder: string; location: string; notKnown: boolean; expectedDiDate: string }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.can("delivery")) return NO_RIGHT("delivery");
  const prodOrder = String(f.prodOrder ?? "");
  const location = String(f.location ?? "").trim().slice(0, 300) || null;
  const notKnown = f.notKnown === true && !location;
  if (!location && !notKnown) return "Enter the delivery location, or tick Not known yet.";
  if (f.expectedDiDate && !isDay(f.expectedDiDate)) return "Pick the expected DI date.";
  const expectedDiDate = notKnown && f.expectedDiDate ? new Date(`${f.expectedDiDate}T00:00:00Z`) : null;
  if (!(await db.salesProdOrder.findFirst({ where: { prodOrder }, select: { prodOrder: true } }))) return `${prodOrder} is not an open production order in the ERP copy.`;
  const old = await db.prodOrderDelivery.findUnique({ where: { prodOrder } });
  const value = { location, notKnown, expectedDiDate, updatedBy: me.email, updatedAt: new Date() };
  await db.$transaction([
    db.prodOrderDelivery.upsert({ where: { prodOrder }, create: { prodOrder, issuedOn: null, ...value }, update: value }),
    db.factoryChange.create({
      data: { by: me.email, tbl: "prod_order_delivery", key: prodOrder, action: old?.location || old?.notKnown ? "edit" : "add", detail: { old: old ? { location: old.location, notKnown: old.notKnown, expectedDiDate: old.expectedDiDate } : null, new: { location, notKnown, expectedDiDate } } },
    }),
  ]);
  changed();
  return null;
}

/** Days allowed and the owner named in the alert (needs the "rules" right). Logged. */
export async function saveDeliveryRules(f: { days: string; owner: string }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change this.";
  if (!me.can("rules")) return NO_RIGHT("rules");
  const days = Number(f.days);
  const owner = String(f.owner ?? "").trim();
  if (!Number.isInteger(days) || days < 0 || days > 30) return "Days must be a whole number from 0 to 30.";
  if (!owner) return "Name the owner.";
  const value = { days, owner };
  const old = deliveryRulesFrom((await db.setting.findUnique({ where: { key: DELIVERY_RULES_KEY } }))?.value);
  await db.$transaction([
    db.setting.upsert({ where: { key: DELIVERY_RULES_KEY }, create: { key: DELIVERY_RULES_KEY, value, description: "MD R5: days after issue by which a production order's delivery location must be recorded, and its owner", updatedBy: me.email }, update: { value, updatedBy: me.email } }),
    db.factoryChange.create({ data: { by: me.email, tbl: "setting", key: DELIVERY_RULES_KEY, action: "edit", detail: { old, new: value } } }),
  ]);
  changed();
  return null;
}
