import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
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
  const columns: SortColumn[] = [
    { key: "prodOrder", label: "Production order", kind: "text", href: `/${plant}/factory/orders` },
    { key: "contractNo", label: "Contract", kind: "text" },
    { key: "fgItemCode", label: "FG item", kind: "text" },
    { key: "stages", label: "Stages fixed", kind: "text" },
    { key: "soFar", label: "RM cost so far (Rs)", kind: "number", format: "num" },
    { key: "full", label: "RM cost in full (Rs)", kind: "number", format: "num" },
    { key: "saleValue", label: "Contract value (Rs)", kind: "number", format: "num" },
    { key: "rmShare", label: "RM % of contract value", kind: "number", format: "num" },
    { key: "unpriced", label: "No FIFO price for", kind: "text" },
  ];
  const rows = costs.map((c) => ({ key: c.prodOrder, prodOrder: c.prodOrder, contractNo: c.contractNo ?? "", fgItemCode: c.fgItemCode ?? "", stages: `${c.fixedStages} of ${c.stages.length}`, soFar: c.soFar, full: c.full, saleValue: c.saleValue, rmShare: c.rmShare, unpriced: c.unpriced.join(", ") }));
  return (
    <FactoryShell plant={plant} page="/cost" title="Stage cost" subtitle="RM and consumables of each stage at FIFO stock prices: fixed as on the day the stage started, provisional (as on today) until then. Freight and PV follow.">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Orders" value={int(costs.length)} />
        <Stat label="RM cost so far (Rs lakh)" value={int(costs.reduce((a, c) => a + c.soFar, 0) / 1e5)} />
        <Stat label="Stages fixed" value={int(costs.reduce((a, c) => a + c.fixedStages, 0))} />
        <Stat label="RM over the contract value" value={int(costs.filter((c) => (c.rmShare ?? 0) > 100).length)} tone={costs.some((c) => (c.rmShare ?? 0) > 100) ? "critical" : undefined} />
      </div>
      <Panel id="orders" title="Production orders" subtitle="So far = cost per unit × quantity done at each stage; in full = × the stage quantity. RM % above 100 can also mean the contract rate is in another unit than the order: check it." glyph="list">
        <SortTable label="Stage cost" columns={columns} rows={rows} rowKey="key" defaultSort={{ key: "rmShare", dir: "desc" }} empty="No production order." />
      </Panel>
    </FactoryShell>
  );
}
