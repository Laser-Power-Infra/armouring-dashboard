import { connection } from "next/server";
import { auth } from "@/auth";
import { FactoryShell } from "@/components/factory/shell";
import { Empty } from "@/components/ui/feedback";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { loadItems } from "@/lib/sales/data";
import { READY_TONE } from "@/lib/sales/status";

export const metadata = { title: "Factory · Ordered items" };
export const instant = false;

const STATUS_TONES = {
  Supplied: "good",
  "Inspected, DI pending": "warning",
  "Offered for inspection": "good",
  "Call requested": "neutral",
  "In production": "neutral",
  "In stock": "good",
  "Produced, not offered": "warning",
  "Production order, no stage": "neutral",
  "No production order": "critical",
} as const;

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

  const columns: SortColumn[] = [
    { key: "contract", label: "Contract item", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id" },
    { key: "owner", label: "Marketing", kind: "text", filter: true },
    { key: "party", label: "Party", kind: "text", filter: true },
    { key: "poNo", label: "Party PO", kind: "text" },
    { key: "item", label: "Item", kind: "text" },
    { key: "ordered", label: "Ordered", kind: "number", format: "num" },
    { key: "toSupply", label: "Left to bill", kind: "number", format: "num" },
    { key: "status", label: "Status", kind: "text", filter: true, tones: STATUS_TONES },
    { key: "stage", label: "Stage at plant", kind: "text", filter: true },
    { key: "kmLeft", label: "km left at plant", kind: "number", format: "km" },
    { key: "nextCall", label: "Inspection call", kind: "date" },
    { key: "callFrom", label: "Call from", kind: "text" },
    { key: "ready", label: "Ready by call?", kind: "text", filter: true, tones: READY_TONE },
    { key: "pv", label: "PV", kind: "text", filter: true },
    { key: "scheduleEnd", label: "Schedule end", kind: "date" },
  ];
  const rows = items.map((i) => ({
    id: i.id, contract: i.contract, owner: i.owner, party: i.party, poNo: i.poNo, item: i.item, ordered: round(i.ordered), toSupply: round(i.toSupply),
    status: i.status, stage: i.stage, kmLeft: i.kmLeft, nextCall: i.nextCall, callFrom: i.callFrom, ready: i.ready, pv: i.pv, scheduleEnd: i.scheduleEnd,
  }));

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
            <SortTable key={JSON.stringify(initialFilters)} label="ordered items" columns={columns} rows={rows} rowKey="id" initialFilters={initialFilters} defaultSort={{ key: "nextCall", dir: "asc" }} />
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

const round = (v: number) => Math.round(v * 1000) / 1000;
