import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { plantWithTab } from "@/lib/plant-request";
import { DIFF_SHARE } from "@/lib/dhulagori/compare";
import { shortDay } from "@/lib/format";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { CheckTable } from "./_check-table";

export const metadata = { title: "ERP vs Grid" };
export const instant = false;

export default async function CheckPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ m?: string | string[] }> }) {
  await connection();
  const [plant, d, sp] = await Promise.all([plantWithTab(params, "/check"), plantData(), searchParams]);
  const m = typeof sp.m === "string" ? sp.m : "";
  const g = d.gridWindow;

  return (
    <Shell
      plant={plant}
      active="/check"
      title="ERP vs Grid"
      subtitle={
        g.to
          ? `ERP is the master. Grid is a cross-check only. Grid covers ${shortDay(g.from)} – ${shortDay(g.to)}, so only those days are compared. Figures in km; marked when they differ by more than ${DIFF_SHARE * 100}% or one side has no figure.`
          : "No Grid data loaded yet."
      }
    >
      <Panel title="Per machine" subtitle="Open a machine for its day-by-day figures">
        <CheckTable props={await tableProps({ name: "dg-check", machineCode: plant.toUpperCase() })} />
      </Panel>

      <div id="days" className="scroll-mt-24">
      <Panel title="Day by day" subtitle={m ? `${m}. Clear the Machine filter for every machine.` : "Every machine. Filter on a machine, or open one above."}>
        <ServerTable name="dg-check-days" machineCode={plant.toUpperCase()} initialFilters={m ? { machine: [m] } : undefined} />
      </Panel>
      </div>
    </Shell>
  );
}
