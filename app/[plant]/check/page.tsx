import { connection } from "next/server";
import { plantData } from "@/lib/dhulagori/data";
import { plantWithTab } from "@/lib/plant-request";
import { DIFF_SHARE } from "@/lib/dhulagori/compare";
import { km, shortDay } from "@/lib/format";
import { Shell } from "@/components/dhulagori/shell";
import { Panel, Badge, Src, Table } from "@/components/dhulagori/ui";

export const metadata = { title: "ERP vs Grid" };
export const instant = false;

const q = (v: number | null) => (v === null ? "–" : km(v, 2));

export default async function CheckPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const [plant, d] = await Promise.all([plantWithTab(params, "/check"), plantData()]);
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
      <Panel title="Per machine" subtitle="Open a row for the day-by-day figures">
        <div className="space-y-1">
          <div className="grid grid-cols-[1fr_6rem_6rem_8rem] gap-3 border-b border-line py-2 text-caption text-ink-2">
            <span>Machine (as named in Grid)</span>
            <span className="text-right">
              <Src s="ERP" /> km
            </span>
            <span className="text-right">
              <Src s="Grid" /> km
            </span>
            <span>Days that differ</span>
          </div>
          {d.gridRows.map((r) => (
            <details key={r.key} className="border-b border-line-2">
              <summary className="grid grid-cols-[1fr_6rem_6rem_8rem] items-center gap-3 py-2 text-label">
                <span>
                  <span className="font-medium">{r.name}</span>
                  <span className="text-caption text-ink-2"> · {r.plant}</span>
                  {!r.machine && (
                    <span className="ml-2">
                      <Badge tone="neutral">No ERP machine: unclear or no WIP godown</Badge>
                    </span>
                  )}
                </span>
                <span className="num text-right">{r.erpKm === null ? <span className="text-caption text-ink-2">Not in km</span> : q(r.erpKm)}</span>
                <span className="num text-right">{q(r.gridKm)}</span>
                <span>{r.erpKm === null ? <Badge tone="neutral">Not compared</Badge> : r.differ ? <Badge tone="warning">{r.differ} differ</Badge> : <Badge tone="good">Match</Badge>}</span>
              </summary>
              {r.days.length > 0 && (
                <div className="pb-3 pl-4">
                  <Table head={["Day", "ERP km", "Grid km", "Gap", ""]}>
                    {r.days.map((x) => (
                      <tr key={x.day}>
                        <td className="num">{shortDay(x.day)}</td>
                        <td className="num">{q(x.erp)}</td>
                        <td className="num">{q(x.grid)}</td>
                        <td className="num">{x.erp !== null && x.grid !== null ? q(x.grid - x.erp) : "–"}</td>
                        <td>{x.differs && <Badge tone="warning">Differs</Badge>}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              )}
            </details>
          ))}
        </div>
      </Panel>
    </Shell>
  );
}
