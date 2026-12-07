import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { loadOrders } from "@/lib/factory/data";
import { dateTime } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Orders" };
export const instant = false;

const STAGE_TONES = { "All stages done": "good", "No SFG lines": "neutral" } as const;

export default async function FactoryOrdersPage({ params, searchParams }: PageProps<"/[plant]/factory/orders">) {
  await connection();
  const plant = await plantOf(params);
  const { rows, pulledAt } = await loadOrders(dbFor(plant));
  // Links from Factory home arrive with a filter: ?stage=Conductor, ?drawing=No drawing.
  const sp = await searchParams;
  const initialFilters = Object.fromEntries((["stage", "drawing", "orderCopy"] as const).flatMap((k) => (typeof sp[k] === "string" ? [[k, sp[k]]] : [])));
  const columns: SortColumn[] = [
    { key: "prodOrder", label: "Order", kind: "text", href: `/${plant}/factory/orders` },
    { key: "party", label: "Customer", kind: "text", filter: true },
    { key: "cable", label: "Cable", kind: "text" },
    { key: "size", label: "Size (sq mm)", kind: "number", format: "num" },
    { key: "cores", label: "Cores", kind: "number", format: "num" },
    { key: "insulation", label: "Insulation", kind: "text", filter: true },
    { key: "lot", label: "Lot", kind: "text", filter: true },
    { key: "stage", label: "Current stage", kind: "text", filter: true, tones: STAGE_TONES },
    { key: "kmLeft", label: "km left", kind: "number", format: "km" },
    { key: "drawing", label: "Drawing", kind: "text", filter: true, tones: { Linked: "good", "No drawing": "warning" } },
    { key: "orderCopy", label: "Order copy mail", kind: "text", filter: true, tones: { Found: "good", "Not found": "warning" } },
  ];
  return (
    <FactoryShell plant={plant} page="/orders" title="Orders" subtitle="Every Club & Run order. Open one to see its stage bar.">
      <Panel id="orders" title="Production orders" subtitle={`Stages from SFG, pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST. km left is at the order's last stage.`} glyph="list">
        <SortTable key={JSON.stringify(initialFilters)} label="orders" columns={columns} rows={rows} rowKey="prodOrder" initialFilters={initialFilters} defaultSort={{ key: "kmLeft", dir: "desc" }} empty="No orders yet. They come from Club & Run." />
      </Panel>
    </FactoryShell>
  );
}
