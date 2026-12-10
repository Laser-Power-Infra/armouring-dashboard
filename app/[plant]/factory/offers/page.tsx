import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dateTime, int, km } from "@/lib/format";
import { loadOfferPlan } from "@/lib/sales/data";
import { rupees } from "@/lib/sales/offer-plan";
import { OffersViews } from "./views";
import type { TableName } from "@/lib/tables/defs";
import { PlanToggle } from "./plan-toggle";
import { factoryMe } from "@/lib/factory/me";
import { OfferRulesForm } from "./rules-form";
import { WhatsAppForm } from "./whatsapp-form";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Offers to raise" };
export const instant = false;

/** The inspection offer to raise today against each client contract: stock on its open MCs plus what is ready by the inspection day. */
export default async function OffersPage({ params, searchParams }: PageProps<"/[plant]/factory/offers">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const livePlan = sp.plan === "live";
  // The lists come from the same plan through /api/tables (lib/tables/defs-offers.ts); scope key "live" = the current plan.
  const table = (name: TableName, more?: { initialFilters?: Record<string, string[]> }) =>
    tableProps({ name, machineCode: plant.toUpperCase(), scopeKey: livePlan ? "live" : undefined, ...more });
  const initialFilters = typeof sp.verdict === "string" ? { verdict: [sp.verdict] } : undefined;
  const [{ contracts, rules, rulesSaved, today, inspectionDay, pulledAt, pvPulledAt, plan: planInfo, entries, readiness, whatsapp, owners }, me, contractsT, linesT, poT, readinessT, raisedT] = await Promise.all([
    loadOfferPlan(dbFor(plant), livePlan),
    factoryMe(),
    table("offers-contracts", { initialFilters }),
    table("offers-lines"),
    table("offers-prod-orders"),
    table("offers-readiness"),
    table("offers-raised"),
  ]);
  const limit = rupees(rules.partOfferMinValue);
  const raise = contracts.filter((c) => c.verdict === "Raise full offer" || c.verdict === "Raise part offer");
  const waiting = contracts.filter((c) => c.verdict === "Wait: full qty needed");
  const held = contracts.filter((c) => c.verdict === "Hold: PV better later");

  return (
    <FactoryShell
      plant={plant}
      page="/offers"
      wide
      title="Inspection offers to raise"
      subtitle={`Raised today ${today} for inspection by ${inspectionDay} (${rules.callLeadDays} days ahead). Stock on open MCs plus Club & Run's ready dates; ERP pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST; PV index and factors read ${pvPulledAt ? dateTime(pvPulledAt) : "–"} IST.`}
    >
      <PlanToggle live={planInfo.live} asOf={planInfo.asOf ? (planInfo.live ? `${dateTime(planInfo.asOf)} IST` : planInfo.asOf.toISOString().slice(0, 10)) : "– (no snapshot yet)"} />
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-5">
        <Stat label="Contracts to offer today" value={int(raise.length)} />
        <Stat label="Offer qty" value={km(raise.reduce((a, c) => a + c.offer, 0), 1)} unit="km" />
        <Stat label="Offer value" value={km(raise.reduce((a, c) => a + c.offerValue, 0) / 1e7, 2)} unit="₹ Cr" />
        <Stat label="Held for a better PV date" value={int(held.length)} tone={held.length ? "warning" : undefined} />
        <Stat label={`Under ${limit}, waiting for full qty`} value={int(waiting.length)} tone={waiting.length ? "warning" : undefined} />
      </div>
      <Panel id="whatsapp" title="Account holders' WhatsApp" subtitle="For offers not ready by their inspection date. Digits with the country code; a 10-digit no. gets 91. Without a no., WhatsApp opens and you pick the contact." glyph="list">
        <WhatsAppForm owners={owners} numbers={whatsapp} canEdit={!!me?.can("rules")} />
      </Panel>
      <Panel id="rules" title="Offer rules" subtitle={`Days between raising the call and the inspection, and the order value from which a part offer may be raised. ${rulesSaved ? `Saved by ${rulesSaved.by ?? "–"}, ${dateTime(rulesSaved.at)} IST.` : "Not saved yet: the defaults apply."}`} glyph="list">
        <OfferRulesForm plant={plant} rules={rules} canEdit={!!me?.can("rules")} />
      </Panel>
      <OffersViews
        canEditLines={!!me?.can("offers")}
        today={today}
        start={sp.view === "lines" || sp.view === "prod-orders" || sp.view === "raised" || sp.view === "readiness" ? sp.view : "contracts"}
        views={[
          {
            key: "contracts",
            label: "By contract",
            note: `A contract of ${limit} or more is proposed under the part inspection scheme with whatever is ready; a smaller one only when every open line can be offered in full. Order value = rate × ordered qty. Variable-price lines whose PV is fixed by the offer date are offered on their favourable date (highest PV of the circular or provisional index months, up to the schedule end).`,
            count: contracts.length,
            table: contractsT,
          },
          {
            key: "lines",
            label: "Offer lines",
            note: `Every contract line with qty left to offer, with its proposed offer date: the first date its qty is in stock or ready by the inspection after it (all of it when a part offer is not allowed), moved to the favourable PV date for variable-price lines. Part offer: acceptable offers what is ready, not acceptable only the full qty; as per order value follows the contract (${limit} or more: part allowed).`,
            count: contracts.reduce((a, c) => a + c.lines.length, 0),
            table: linesT,
          },
          {
            key: "prod-orders",
            label: "Production orders",
            note: `Every production order recorded against a proposed line, its stage and km left in this plant, and Club & Run's ready date. Only km left ready by ${inspectionDay} counts in the offer.`,
            count: contracts.reduce((a, c) => a + c.lines.reduce((b, l) => b + l.prodOrders.length, 0), 0),
            table: poT,
          },
          {
            key: "readiness",
            label: "Offers vs readiness",
            note: "Every offer raised in the ERP, inspection done or pending. Done ones are listed for reference only: not checked and no message. Pending ones are checked against the line's MC stock (less inspected, not billed) plus production ready by the inspection date. Where it is short, WhatsApp opens with a message to the account holder: you check it and press send.",
            count: readiness.length,
            table: readinessT,
          },
          {
            key: "raised",
            label: "Raised in app",
            note: "Inspection offers raised from this app. The ERP is not written: raise the same offer in the ERP. An entry counts against its line until an ERP copy taken after it shows the offer.",
            count: entries.length,
            table: raisedT,
          },
        ]}
      />
    </FactoryShell>
  );
}
