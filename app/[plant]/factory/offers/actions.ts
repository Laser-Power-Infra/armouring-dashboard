"use server";

import { changed } from "@/lib/cached";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { actionDb } from "@/lib/plant-request";
import { OFFER_RULES_KEY, offerRulesFrom } from "@/lib/sales/offer-plan";

/** Saves the offer rules (needs the "rules" right). Lakh are entered; ₹ are stored. Logged with the old and new values. */
export async function saveOfferRules(f: { callLeadDays: string; partOfferMinLakh: string }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to change the offer rules.";
  if (!me.can("rules")) return NO_RIGHT("rules");
  const days = Number(f.callLeadDays);
  const lakh = Number(f.partOfferMinLakh);
  if (!Number.isInteger(days) || days < 0 || days > 60) return "Days ahead must be a whole number from 0 to 60.";
  if (!Number.isFinite(lakh) || lakh < 0) return "The part-offer value must be a number of lakh, 0 or more.";
  const value = { callLeadDays: days, partOfferMinValue: Math.round(lakh * 1e5) };
  const db = await actionDb();
  const old = offerRulesFrom((await db.setting.findUnique({ where: { key: OFFER_RULES_KEY } }))?.value);
  await db.$transaction([
    db.setting.upsert({
      where: { key: OFFER_RULES_KEY },
      create: { key: OFFER_RULES_KEY, value, description: "Inspection offers to raise: call lead days and the order value (₹) from which a part offer may be raised", updatedBy: me.email },
      update: { value, updatedBy: me.email },
    }),
    db.factoryChange.create({ data: { by: me.email, tbl: "setting", key: OFFER_RULES_KEY, action: "edit", detail: { old, new: value } } }),
  ]);
  changed();
  return null;
}
