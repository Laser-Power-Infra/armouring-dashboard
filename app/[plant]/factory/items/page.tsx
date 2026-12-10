import { connection } from "next/server";
import { auth } from "@/auth";
import { FactoryShell } from "@/components/factory/shell";
import { Empty } from "@/components/ui/feedback";
import { Panel, Stat } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { loadItems } from "@/lib/sales/data";

export const metadata = { title: "Factory · Ordered items" };
export const instant = false;

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");

/** One row per ordered item (open contract line): what was ordered, where it stands, the next inspection call and PV. */
export default async function FactoryItemsPage({ params, searchParams }: PageProps<"/[plant]/factory/items">) {
  await connection();
  const plant = await plantOf(params);
  if (plant !== "kgp")
    return (
      <FactoryShell plant={plant} page="/items" title="Ordered items">
        <Panel id="items" title="Ordered items" glyph="list">
          <Empty>The sales chain is read for Kharagpur only.</Empty>
        </Panel>
      </FactoryShell>
    );
  const [{ items, pulledAt, today }, session] = await Promise.all([loadItems(dbFor(plant)), auth()]);
  const sp = await searchParams;
  const initialFilters: Record<string, string> = Object.fromEntries((["owner", "status", "ready", "pv"] as const).flatMap((k) => (typeof sp[k] === "string" ? [[k, sp[k]]] : [])));
  // A marketing person lands on their own items; "all" in the link (?owner=) or Clear filters shows everyone's.
  const me = session?.user?.name ? items.find((i) => i.owner && norm(i.owner) === norm(session.user!.name!))?.owner : undefined;
  if (me && !("owner" in initialFilters)) initialFilters.owner = me;
  if (initialFilters.owner === "all") delete initialFilters.owner;

  const open = items.filter((i) => i.status !== "Supplied");
  const in14 = new Date(Date.parse(`${today}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  const soon = open.filter((i) => i.nextCall && i.nextCall >= today && i.nextCall <= in14);
  const late = open.filter((i) => i.ready === "Late" || i.ready === "Stock short");
  const pvCheck = open.filter((i) => i.pvCheck);


  return (
    <FactoryShell plant={plant} page="/items" title="Ordered items" subtitle={`Each open contract line, from the ERP through SFG (copied ${pulledAt ? dateTime(pulledAt) : "–"} IST). Open one for its whole chain, enquiry to dispatch.`}>
      {items.length ? (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
            <Stat label="Items still to supply" value={int(open.length)} />
            <Stat label="Inspection calls in 14 days" value={int(soon.length)} />
            <Stat label="Late or short for the call" value={int(late.length)} tone={late.length ? "critical" : undefined} />
            <Stat label="PV to check on the contract" value={int(pvCheck.length)} tone={pvCheck.length ? "warning" : undefined} />
          </div>
          <Panel id="items" title="Items" subtitle="Quantities in the item's unit (mostly km). Ready by call? uses the stock on its MCs, then Club & Run's expected FG date." glyph="list">
            <ServerTable name="factory-items" machineCode={plant.toUpperCase()} initialFilters={Object.fromEntries(Object.entries(initialFilters).map(([k, v]) => [k, [v]]))} />
          </Panel>
        </>
      ) : (
        <Panel id="items" title="Items" glyph="list">
          <Empty>No contract lines copied from the ERP yet. The order-chain job (/api/jobs/order-chain) fills them.</Empty>
        </Panel>
      )}
    </FactoryShell>
  );
}
