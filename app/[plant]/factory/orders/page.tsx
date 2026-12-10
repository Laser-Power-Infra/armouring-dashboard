import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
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
    <FactoryShell plant={plant} page="/orders" title="Orders" updated={pulledAt ? dateTime(pulledAt) : "–"} subtitle="Every Club & Run production order, with its stages from SFG. km left is at the order's last stage. Open one to see its stage bar.">
      <ServerTable name="factory-orders" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
    </FactoryShell>
  );
}
