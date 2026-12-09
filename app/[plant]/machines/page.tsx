import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { dateTime, shortDay } from "@/lib/format";
import { auth } from "@/auth";
import { plantWithTab } from "@/lib/plant-request";
import { Button } from "@/components/ui/button";
import { syncNow } from "../_dhulagori-actions";
import { Shell } from "@/components/dhulagori/shell";
import { Panel, Badge, Src, Table } from "@/components/dhulagori/ui";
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
        <Table head={["Series", "Machines", "Plant codes", "Status"]}>
          {[...series].map(([s, ms]) => (
            <tr key={s}>
              <td className="font-medium">{s}</td>
              <td className="num">{ms.length}</td>
              <td className="num">{[...new Set(ms.map((m) => m.plant))].sort().join(", ")}</td>
              <td>
                <Badge tone="warning">Assumed from data</Badge>
              </td>
            </tr>
          ))}
        </Table>
      </Panel>

      <Panel title={`Machines (${d.machines.length})`} subtitle="Assumed from data. Source: ERP">
        <Table head={["Machine", "Series", "ERP godown", "Plant", "Days of production", "First – last day", "Makes (item group)", "Status"]}>
          {d.machines.map((m) => (
            <tr key={m.code}>
              <td className="font-medium">{m.name}</td>
              <td>{m.series}</td>
              <td>
                <span className="num">{m.code}</span> <span className="text-ink-2">{m.godown}</span>
              </td>
              <td className="num">{m.plant}</td>
              <td className="num">{m.daysAll}</td>
              <td className="num whitespace-nowrap">
                {shortDay(m.firstDay)} – {shortDay(m.lastDay)}
              </td>
              <td className="text-ink-2">{m.groups.slice(0, 3).join(", ")}</td>
              <td>
                <Badge tone="warning">Assumed from data</Badge>
              </td>
            </tr>
          ))}
        </Table>
      </Panel>

      <ConductorRules />

      <Panel title={`Unclear (${d.unclear.length})`} subtitle="Left out of capacity and cards until the MD decides.">
        <Table head={["ERP godown", "Why unclear", "Days with production"]}>
          {d.unclear.map((u) => (
            <tr key={u.code}>
              <td>
                <span className="num">{u.code}</span> {u.godown}
              </td>
              <td>{u.reason}</td>
              <td className="num">{u.days}</td>
            </tr>
          ))}
        </Table>
      </Panel>
    </Shell>
  );
}
