import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { plantWithTab } from "@/lib/plant-request";
import { DIFF_SHARE } from "@/lib/dhulagori/compare";
import { shortDay } from "@/lib/format";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
import { ServerTable, tableProps } from "@/components/table/server-table";
import type { SideItem } from "@/lib/nav";
import { CheckTable } from "./_check-table";

export const metadata = { title: "ERP vs Grid" };
export const instant = false;

export default async function CheckPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ m?: string | string[]; view?: string | string[] }> }) {
  await connection();
  const [plant, d, sp] = await Promise.all([plantWithTab(params, "/check"), plantData(), searchParams]);
  const m = typeof sp.m === "string" ? sp.m : "";
  const g = d.gridWindow;
  // Per machine or day by day, picked in the sidebar (user, 10-Dec-26); a machine opened from the first (?m=) shows its days.
  const days = !!m || sp.view === "days";
  const views: SideItem[] = [
    { label: "Per machine", path: "/check", href: `/${plant}/check`, current: !days },
    { label: "Day by day", path: "/check", href: `/${plant}/check?view=days`, current: days },
  ];

  return (
    <Shell
      plant={plant}
      active="/check"
      title="ERP vs Grid"
      views={views}
      subtitle={
        g.to
          ? `ERP is the master; Grid is a cross-check only. Grid covers ${shortDay(g.from)} – ${shortDay(g.to)}, so only those days are compared. Figures in km, marked when they differ by more than ${DIFF_SHARE * 100}% or one side has no figure.`
          : "No Grid data loaded yet."
      }
    >
      {days ? (
        <Panel title="Day by day" subtitle={m ? `${m}. Clear the Machine filter for every machine.` : "Every machine. Filter on a machine, or open one from Per machine."}>
          <ServerTable name="dg-check-days" machineCode={plant.toUpperCase()} initialFilters={m ? { machine: [m] } : undefined} />
        </Panel>
      ) : (
        <Panel title="Per machine" subtitle="Open a machine for its day-by-day figures">
          <CheckTable props={await tableProps({ name: "dg-check", machineCode: plant.toUpperCase() })} />
        </Panel>
      )}
    </Shell>
  );
}
