import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SettingsSheet } from "@/components/ui/sheet";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dateTime, int, km } from "@/lib/format";
import type { IconName, SideItem } from "@/lib/nav";
import { loadOfferPlan } from "@/lib/sales/data";
import { rupees } from "@/lib/sales/offer-plan";
import { OfferView, type ViewKey } from "./views";
import type { TableName } from "@/lib/tables/defs";
import { PlanToggle } from "./plan-toggle";
import { factoryMe } from "@/lib/factory/me";
import { OfferRulesForm } from "./rules-form";
import { WhatsAppForm } from "./whatsapp-form";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Offers to raise" };
export const instant = false;

const VIEWS: { key: ViewKey; label: string; icon: IconName; table: TableName }[] = [
  { key: "contracts", label: "By contract", icon: "file-signature", table: "offers-contracts" },
  { key: "lines", label: "Offer lines", icon: "layers", table: "offers-lines" },
  { key: "prod-orders", label: "Production orders", icon: "factory", table: "offers-prod-orders" },
  { key: "readiness", label: "Offers vs readiness", icon: "timer", table: "offers-readiness" },
  { key: "raised", label: "Raised in app", icon: "inbox", table: "offers-raised" },
];

/** The inspection offer to raise today against each client contract: stock on its open MCs plus what is ready by the inspection day. */
export default async function OffersPage({ params, searchParams }: PageProps<"/[plant]/factory/offers">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const livePlan = sp.plan === "live";
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const verdict = typeof sp.verdict === "string" ? sp.verdict : undefined;
  // The lists come from the same plan through /api/tables (lib/tables/defs-offers.ts); scope key "live" = the current plan.
  const [{ contracts, rules, rulesSaved, today, inspectionDay, pulledAt, pvPulledAt, plan: planInfo, entries, readiness, whatsapp, owners }, me, table] = await Promise.all([
    loadOfferPlan(dbFor(plant), livePlan),
    factoryMe(),
    tableProps({ name: view.table, machineCode: plant.toUpperCase(), scopeKey: livePlan ? "live" : undefined, initialFilters: view.key === "contracts" && verdict ? { verdict: [verdict] } : undefined }),
  ]);
  const limit = rupees(rules.partOfferMinValue);
  const raise = contracts.filter((c) => c.verdict === "Raise full offer" || c.verdict === "Raise part offer");
  const waiting = contracts.filter((c) => c.verdict === "Wait: full qty needed");
  const held = contracts.filter((c) => c.verdict === "Hold: PV better later");
  // Settings and thresholds: the admin only (edit.settings, lib/access/roles.ts).
  const canRules = !!me?.may("edit.settings");

  const notes: Record<ViewKey, string> = {
    contracts: `A contract of ${limit} or more is offered under the part inspection scheme with whatever is ready; a smaller one only when every open line can be offered in full. Variable-price lines are offered on their favourable PV date (highest PV up to the schedule end).`,
    lines: `Every contract line with qty left to offer and its proposed date: the first date its qty is in stock or ready by the inspection after it, moved to the favourable PV date for variable-price lines. As per order value: ${limit} or more allows a part offer.`,
    "prod-orders": `Production orders against each proposed line, their stage, km left here and Club & Run's ready date. Only km ready by ${inspectionDay} counts in the offer.`,
    readiness: "Offers raised in the ERP. Pending ones are checked against MC stock plus production ready by the inspection date; where short, WhatsApp opens with a message to the account holder for you to send. Done ones are for reference only.",
    raised: "Offers raised from this app. The ERP is not written: raise the same offer there. An entry counts against its line until an ERP copy shows the offer.",
  };
  const counts: Record<ViewKey, number> = {
    contracts: contracts.length,
    lines: contracts.reduce((a, c) => a + c.lines.length, 0),
    "prod-orders": contracts.reduce((a, c) => a + c.lines.reduce((b, l) => b + l.prodOrders.length, 0), 0),
    readiness: readiness.length,
    raised: entries.length,
  };
  const href = (key: ViewKey) => {
    const q = new URLSearchParams();
    if (key !== "contracts") q.set("view", key);
    if (livePlan) q.set("plan", "live");
    if (key === "contracts" && verdict) q.set("verdict", verdict);
    return `/${plant}/factory/offers${q.size ? `?${q}` : ""}`;
  };
  const views: SideItem[] = VIEWS.map((v) => ({ label: v.label, path: "/factory/offers", href: href(v.key), icon: v.icon, current: v.key === view.key, count: counts[v.key] }));
  const planAsOf = planInfo.asOf ? (planInfo.live ? dateTime(planInfo.asOf) : planInfo.asOf.toISOString().slice(0, 10)) : "no snapshot yet";

  return (
    <FactoryShell
      plant={plant}
      page="/offers"
      title="Inspection offers to raise"
      views={views}
      updated={pulledAt ? dateTime(pulledAt) : "–"}
      subtitle={`Raised today (${today}) for inspection by ${inspectionDay}: stock on open MCs plus what Club & Run has ready by then. Ready dates ${planInfo.live ? "worked out from today's plan at" : "from the snapshot of"} ${planAsOf}; PV index read ${pvPulledAt ? dateTime(pvPulledAt) : "–"}.`}
      actions={
        <>
          <PlanToggle live={planInfo.live} />
          <SettingsSheet title="Offer settings">
            <Panel id="rules" title="Offer rules" subtitle={rulesSaved ? `Saved by ${rulesSaved.by ?? "–"}, ${dateTime(rulesSaved.at)}.` : "Not saved yet: the defaults apply."}>
              <OfferRulesForm plant={plant} rules={rules} canEdit={canRules} />
            </Panel>
            <Panel id="whatsapp" title="Account holders' WhatsApp" subtitle="For offers not ready by their inspection date. Digits with the country code; a 10-digit no. gets 91. Without a no., WhatsApp opens and you pick the contact.">
              <WhatsAppForm owners={owners} numbers={whatsapp} canEdit={canRules} />
            </Panel>
          </SettingsSheet>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-5">
        <Stat label="Contracts to offer today" value={int(raise.length)} />
        <Stat label="Offer qty" value={km(raise.reduce((a, c) => a + c.offer, 0), 1)} unit="km" />
        <Stat label="Offer value" value={km(raise.reduce((a, c) => a + c.offerValue, 0) / 1e7, 2)} unit="₹ Cr" />
        <Stat label="Held for a better PV date" value={int(held.length)} tone={held.length ? "warning" : undefined} />
        <Stat label={`Under ${limit}, waiting for full qty`} value={int(waiting.length)} tone={waiting.length ? "warning" : undefined} />
      </div>
      <Panel id="list" title={view.label} subtitle={notes[view.key]}>
        <OfferView view={view.key} table={table} canEditLines={!!me?.can("offers")} today={today} />
      </Panel>
    </FactoryShell>
  );
}
