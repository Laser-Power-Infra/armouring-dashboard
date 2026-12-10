import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { loadBomChecks } from "@/lib/factory/bom-data";
import { dbFor } from "@/lib/db";
import { int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · BOM: MC stage to production" };
export const instant = false;

/** The BOM fixed at MC stage (non-chain) against what each production order is made with (chain BOMs), with flags. */
export default async function BomPage({ params, searchParams }: PageProps<"/[plant]/factory/bom">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const db = dbFor(plant);
  const [checks, changes] = await Promise.all([loadBomChecks(db), db.mcBomChange.findMany({ orderBy: { at: "desc" } })]);
  const initialFilters = typeof sp.flag === "string" ? { flag: [sp.flag] } : undefined;
  return (
    <FactoryShell plant={plant} page="/bom" title="BOM: MC stage to production" subtitle="The non-chain BOM fixed at MC stage (BOM sheet) against the chain BOMs each production order is made with, rolled up per unit of the cable.">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Orders checked" value={int(checks.length)} />
        <Stat label="Different chain BOM" value={int(checks.filter((c) => c.chain === "Different chain BOM").length)} tone="critical" />
        <Stat label="Weight more than MC BOM" value={int(checks.filter((c) => c.changed.some((m) => m.diff > 0)).length)} tone="critical" />
        <Stat label="MC BOM / drum / packing changes logged" value={int(changes.length)} tone={changes.length ? "warning" : undefined} />
      </div>
      <Panel id="orders" title="Production orders" subtitle="Weights in kg per unit of the cable. A material counts as moved when it changes by more than 2 %." glyph="list">
        <ServerTable name="factory-bom-checks" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
      <Panel id="changes" title="Changes in the MC-stage BOM" subtitle="Seen between two copies of the BOM sheet: BOM, drum or packing length." glyph="list">
        <ServerTable name="factory-bom-changes" machineCode={plant.toUpperCase()} />
      </Panel>
    </FactoryShell>
  );
}
