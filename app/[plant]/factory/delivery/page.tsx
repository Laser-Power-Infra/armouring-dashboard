import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { db } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { loadDelivery } from "@/lib/sales/delivery-data";
import { DeliveryRulesForm, DeliveryTable } from "./parts";

export const metadata = { title: "Factory · Delivery location" };
export const instant = false;

/** MD R5: the delivery location of every open production order (both plants), recorded within 3 days of issue. */
export default async function DeliveryPage({ params, searchParams }: PageProps<"/[plant]/factory/delivery">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const [{ rows, rules, today, pending, overdue }, me] = await Promise.all([loadDelivery(db), factoryMe()]);
  const columns: SortColumn[] = [
    { key: "state", label: "Status", kind: "text", filter: true, tones: { Overdue: "critical", Pending: "warning", "Not known yet": "neutral", Recorded: "good" } },
    { key: "prodOrder", label: "Production order", kind: "text" },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "accountHolder", label: "Account holder", kind: "text", filter: true },
    { key: "contracts", label: "Contract", kind: "text" },
    { key: "items", label: "Item", kind: "text" },
    { key: "issuedOn", label: "Issued (first in ERP copy)", kind: "date" },
    { key: "daysPending", label: "Days pending", kind: "number", format: "num" },
    { key: "location", label: "Delivery location", kind: "text" },
    { key: "expectedDiDate", label: "Expected DI date", kind: "date" },
    { key: "deliveryTerms", label: "Delivery terms (contract)", kind: "text" },
    { key: "updated", label: "Recorded by", kind: "text" },
  ];
  const tableRows = rows.map((r) => ({
    key: r.prodOrder,
    prodOrder: r.prodOrder,
    state: r.state,
    party: r.party,
    accountHolder: r.accountHolder,
    contracts: r.contracts.join(", "),
    items: r.items.join(", "),
    issuedOn: r.issuedOn ?? "Before 09-Dec-26",
    daysPending: r.daysPending,
    location: r.location ?? (r.notKnown ? "Not known yet" : ""),
    notKnown: r.notKnown ? 1 : 0,
    expectedDiDate: r.expectedDiDate,
    deliveryTerms: r.deliveryTerms,
    updated: r.updatedBy ? `${r.updatedBy}, ${dateTime(r.updatedAt!)} IST` : "",
  }));
  const initialFilters = typeof sp.state === "string" ? { state: sp.state } : undefined;
  return (
    <FactoryShell plant={plant} page="/delivery" title="Delivery location" subtitle={`MD rule R5: every production order's delivery address recorded within ${rules.days} days of issue; owner ${rules.owner}. "Not known yet" with the expected DI date is allowed where the store is fixed only by DI. Both plants. Today ${today}.`} wide>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Open production orders" value={int(rows.length)} />
          <Stat label="Location pending" value={int(pending)} tone={pending ? "warning" : undefined} />
          <Stat label={`Past ${rules.days} days`} value={int(overdue)} tone={overdue ? "critical" : undefined} />
          <Stat label="Not known yet" value={int(rows.filter((r) => r.state === "Not known yet").length)} />
        </div>
        <p className="text-caption text-ink-2">
          Issued = the day the order first appeared in the ERP copy (the ERP copy has no issue date). Orders already open on 09-Dec-26 count as past the {rules.days} days. A starting value from the quotation or contract will be added once that source is confirmed.
        </p>
        <DeliveryTable columns={columns} rows={tableRows} canEdit={!!me?.can("delivery")} initialFilters={initialFilters} />
        <Panel id="rules" title="Rule" subtitle="Days allowed after issue and the owner named in the alert." glyph="list">
          <DeliveryRulesForm days={rules.days} owner={rules.owner} canEdit={!!me?.can("rules")} />
        </Panel>
      </div>
    </FactoryShell>
  );
}
