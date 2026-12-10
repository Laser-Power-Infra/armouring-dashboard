import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { loadOrders } from "@/lib/factory/data";
import { dateTime } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Orders" };
export const instant = false;

export default async function FactoryOrdersPage({ params, searchParams }: PageProps<"/[plant]/factory/orders">) {
  await connection();
  const plant = await plantOf(params);
  const { pulledAt } = await loadOrders(dbFor(plant));
  // Links from Factory home arrive with a filter: ?stage=Conductor, ?drawing=No drawing.
  const sp = await searchParams;
  const initialFilters = Object.fromEntries((["stage", "drawing", "orderCopy"] as const).flatMap((k) => (typeof sp[k] === "string" ? [[k, [sp[k]]]] : [])));
  return (
    <FactoryShell plant={plant} page="/orders" title="Orders" subtitle="Every Club & Run order. Open one to see its stage bar.">
      <Panel id="orders" title="Production orders" subtitle={`Stages from SFG, pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST. km left is at the order's last stage.`} glyph="list">
        <ServerTable name="factory-orders" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
    </FactoryShell>
  );
}
