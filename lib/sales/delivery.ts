// MD rule R5/R6 (08-Dec-26): every production order has its delivery location recorded within a set number of days
// (default 3) of issue, owner Jayanta; "Not known yet" with an expected DI date is allowed. Pending ones are shown on top
// of every page. Production orders, contracts and parties come from the ERP copy (sales_* tables). Pure helpers here.

export const DELIVERY_RULES_KEY = "delivery_location_rules";
export type DeliveryRules = { days: number; owner: string };
export const DEFAULT_DELIVERY_RULES: DeliveryRules = { days: 3, owner: "Jayanta" };
export function deliveryRulesFrom(v: unknown): DeliveryRules {
  const o = (v && typeof v === "object" ? v : {}) as Partial<DeliveryRules>;
  return {
    days: Number.isInteger(o.days) && o.days! >= 0 && o.days! <= 30 ? o.days! : DEFAULT_DELIVERY_RULES.days,
    owner: typeof o.owner === "string" && o.owner.trim() ? o.owner.trim() : DEFAULT_DELIVERY_RULES.owner,
  };
}

export type DeliveryState = "Recorded" | "Not known yet" | "Pending" | "Overdue";
const DAY = 86_400_000;

/**
 * A production order's delivery state. Recorded: a location. Not known yet: marked so (with the expected DI date if any).
 * Otherwise Pending, Overdue once the days are up; an order with no issue date (open before tracking) is Overdue.
 */
export function deliveryState(r: { location: string | null; notKnown: boolean; issuedOn: string | null }, today: string, rules: DeliveryRules): { state: DeliveryState; daysPending: number | null } {
  if (r.location?.trim()) return { state: "Recorded", daysPending: null };
  if (r.notKnown) return { state: "Not known yet", daysPending: null };
  if (!r.issuedOn) return { state: "Overdue", daysPending: null };
  const days = Math.round((new Date(`${today}T00:00:00Z`).getTime() - new Date(`${r.issuedOn}T00:00:00Z`).getTime()) / DAY);
  return { state: days >= rules.days ? "Overdue" : "Pending", daysPending: days };
}
