import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { dateTime, shortDay } from "@/lib/format";
import { ServerTable } from "@/components/table/server-table";
import { auth } from "@/auth";
import { plantWithTab } from "@/lib/plant-request";
import { Button } from "@/components/ui/button";
import { syncNow } from "../_dhulagori-actions";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
import type { SideItem } from "@/lib/nav";
import { ConductorRules } from "./_conductor";

export const metadata = { title: "Series & machines" };
export const instant = false;

const VIEWS = [
  { key: "machines", label: "Machines" },
  { key: "series", label: "Series" },
  { key: "rules", label: "Conductor rules" },
  { key: "jobs", label: "Conductor jobs" },
  { key: "unclear", label: "Unclear" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default async function MachinesPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ view?: string | string[] }> }) {
  await connection();
  const [plant, d, session, sp] = await Promise.all([plantWithTab(params, "/machines"), plantData(), auth(), searchParams]);
  const run = (label: string, r: typeof d.sync.erp) => `${label}: ${r?.finishedAt ? `loaded ${dateTime(r.finishedAt)}, ${r.rows} rows` : "not loaded yet"}.`;
  const series = Map.groupBy(d.machines, (m) => m.series);
  // One table at a time, picked in the sidebar (user, 10-Dec-26); machines needs no query.
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "machines";
  const count: Partial<Record<View, number>> = { machines: d.machines.length, series: series.size, unclear: d.unclear.length };
  const views: SideItem[] = VIEWS.map((v) => ({ label: v.label, path: "/machines", href: `/${plant}/machines${v.key === "machines" ? "" : `?view=${v.key}`}`, current: v.key === view, count: count[v.key] }));

  return (
    <Shell
      plant={plant}
      active="/machines"
      title="Series & machines"
      views={views}
      updated={d.sync.erp?.finishedAt ? dateTime(d.sync.erp.finishedAt) : undefined}
      actions={
        session?.user?.role === "admin" && (
          <form action={syncNow}>
            <Button type="submit">Load data now</Button>
          </form>
        )
      }
      subtitle={
        <div className="space-y-2">
          <p>Worked out from ERP data alone (stock movement, production receipts). Every machine is assumed from data until the MD confirms it. Nothing is filled from Kharagpur.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Machine: each ERP godown named &quot;&lt;machine&gt; WIP - P00xx&quot;; its production is what ERP records as received into it.</li>
            <li>Plant: the plant code in the godown name. P0061 (KGP Shed 1), P0049 (Kharagpur) and godowns marked KGP are dropped.</li>
            <li>Series: the machine name without its number (EXTRUDER NO-23 → EXTRUDER).</li>
            <li>Days of production: days with any production received ({d.window.to ? `up to ${shortDay(d.window.to)}` : "not loaded yet"}).</li>
            <li>Unclear: general godowns, godowns with no plant code, closed godowns, and machines the Kharagpur dashboard also uses.</li>
          </ul>
          <p className="num">
            {run("ERP", d.sync.erp)} {run("Grid (cross-check only)", d.sync.grid)}
            {d.gridWindow.to && ` Grid covers ${shortDay(d.gridWindow.from)} – ${shortDay(d.gridWindow.to)} only.`}
          </p>
        </div>
      }
    >
      {view === "machines" && (
        <Panel title="Machines" subtitle="Assumed from data. Source: ERP">
          <ServerTable name="dg-machines" machineCode={plant.toUpperCase()} />
        </Panel>
      )}
      {view === "series" && (
        <Panel title="Series" subtitle="Assumed from data">
          <ServerTable name="dg-series" machineCode={plant.toUpperCase()} />
        </Panel>
      )}
      {(view === "rules" || view === "jobs") && <ConductorRules show={view} />}
      {view === "unclear" && (
        <Panel title="Unclear" subtitle="Left out of capacity and cards until the MD decides.">
          <ServerTable name="dg-unclear" machineCode={plant.toUpperCase()} />
        </Panel>
      )}
    </Shell>
  );
}
