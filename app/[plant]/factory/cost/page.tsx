import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { orderCosts } from "@/lib/factory/cost-data";
import { dbFor } from "@/lib/db";
import { int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Stage cost" };
export const instant = false;

/** Provisional actual RM cost of every production order, stage by stage, at FIFO prices fixed on each stage's start day. */
export default async function CostPage({ params }: PageProps<"/[plant]/factory/cost">) {
  await connection();
  const plant = await plantOf(params);
  const costs = await orderCosts(dbFor(plant));
  return (
    <FactoryShell plant={plant} page="/cost" title="Stage cost" subtitle="RM and consumables of each stage at FIFO stock prices: fixed as on the day the stage started, provisional (as on today) until then. Freight and PV follow.">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Orders" value={int(costs.length)} />
        <Stat label="RM cost so far (Rs lakh)" value={int(costs.reduce((a, c) => a + c.soFar, 0) / 1e5)} />
        <Stat label="Stages fixed" value={int(costs.reduce((a, c) => a + c.fixedStages, 0))} />
        <Stat label="RM over the contract value" value={int(costs.filter((c) => (c.rmShare ?? 0) > 100).length)} tone={costs.some((c) => (c.rmShare ?? 0) > 100) ? "critical" : undefined} />
      </div>
      <Panel id="orders" title="Production orders" subtitle="So far = cost per unit × quantity done at each stage; in full = × the stage quantity. RM % above 100 can also mean the contract rate is in another unit than the order: check it." glyph="list">
        <ServerTable name="factory-cost" machineCode={plant.toUpperCase()} />
      </Panel>
    </FactoryShell>
  );
}
