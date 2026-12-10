import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { dateTime, shortDay } from "@/lib/format";
import { ServerTable } from "@/components/table/server-table";
import { auth } from "@/auth";
import { plantWithTab } from "@/lib/plant-request";
import { Button } from "@/components/ui/button";
import { syncNow } from "../_dhulagori-actions";
import { Shell } from "@/components/dhulagori/shell";
import { Panel, Src } from "@/components/dhulagori/ui";
import { ConductorRules } from "./_conductor";

export const metadata = { title: "Series & machines" };
export const instant = false;

export default async function MachinesPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const [plant, d, session] = await Promise.all([plantWithTab(params, "/machines"), plantData(), auth()]);
  const run = (r: typeof d.sync.erp) => (r?.finishedAt ? `${dateTime(r.finishedAt)} · ${r.rows} rows` : "Not loaded yet");
  const series = Map.groupBy(d.machines, (m) => m.series);

  return (
    <Shell
      plant={plant}
      active="/machines"
      title="Series & machines"
      subtitle="Worked out from ERP data alone. Every machine is assumed from data until the MD confirms it. Nothing is filled from Kharagpur."
    >
      <Panel
        title="Data"
        subtitle="ERP production is the master. Grid is a cross-check only."
        aside={
          session?.user?.role === "admin" && (
            <form action={syncNow}>
              <Button type="submit">Load data now</Button>
            </form>
          )
        }
      >
        <dl className="grid gap-3 text-label sm:grid-cols-2">
          <div>
            <dt className="text-ink-2">
              <Src s="ERP" /> Stock movement, production receipts
            </dt>
            <dd className="num mt-1">{run(d.sync.erp)}</dd>
          </div>
          <div>
            <dt className="text-ink-2">
              <Src s="Grid" /> Shop-floor production entries
            </dt>
            <dd className="num mt-1">{run(d.sync.grid)}</dd>
            {d.gridWindow.to && (
              <dd className="num text-ink-2">
                Covers {shortDay(d.gridWindow.from)} – {shortDay(d.gridWindow.to)} only
              </dd>
            )}
          </div>
        </dl>
      </Panel>
      <Panel title="How it was decided" subtitle="Source: ERP stock movement, production receipts">
        <ul className="list-disc space-y-1 pl-5 text-body">
          <li>
            <b>Machine</b>: each ERP godown named &quot;&lt;machine&gt; WIP - P00xx&quot; is one machine. Its production is what the ERP records as received into that godown.
          </li>
          <li>
            <b>Plant</b>: the plant code in the godown name. P0061 (KGP Shed 1), P0049 (Kharagpur) and any godown marked KGP are Kharagpur and are dropped.
          </li>
          <li>
            <b>Series</b>: the machine name without its number (EXTRUDER NO-23 → EXTRUDER).
          </li>
          <li>
            <b>Days of production</b>: days with any production received, in all ERP data held ({d.window.to ? `up to ${shortDay(d.window.to)}` : "not loaded yet"}).
          </li>
          <li>
            <b>Unclear</b>: left out and listed below: general godowns, godowns with no plant code, closed godowns, and machines the Kharagpur dashboard also uses.
          </li>
        </ul>
      </Panel>

      <Panel title={`Series (${series.size})`} subtitle="Assumed from data">
        <ServerTable name="dg-series" machineCode={plant.toUpperCase()} />
      </Panel>

      <Panel title={`Machines (${d.machines.length})`} subtitle="Assumed from data. Source: ERP">
        <ServerTable name="dg-machines" machineCode={plant.toUpperCase()} />
      </Panel>

      <ConductorRules />

      <Panel title={`Unclear (${d.unclear.length})`} subtitle="Left out of capacity and cards until the MD decides.">
        <ServerTable name="dg-unclear" machineCode={plant.toUpperCase()} />
      </Panel>
    </Shell>
  );
}
