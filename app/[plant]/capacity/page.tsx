import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { plantWithTab } from "@/lib/plant-request";
import { plantData } from "@/lib/dhulagori/data";
import { BASES, BASIS_LABEL, MD_BADGE, SHUTDOWN_DAYS } from "@/lib/dhulagori/capacity";
import { qu } from "@/lib/tables/defs-other";
import { ServerTable } from "@/components/table/server-table";
import { dateTime, km, shortDay } from "@/lib/format";
import { Shell } from "@/components/dhulagori/shell";
import { Panel, Badge, Src, Table } from "@/components/dhulagori/ui";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { confirmMachine, saveSettings } from "../_dhulagori-actions";

export const metadata = { title: "Capacity" };
export const instant = false;

export default async function CapacityPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const [plant, d, session, last] = await Promise.all([plantWithTab(params, "/capacity"), plantData(), auth(), db.dgCapacitySetting.findFirst({ orderBy: { at: "desc" } })]);
  const isMd = session?.user?.role === "admin";
  const set = d.settings;
  const rows = d.machines.flatMap((m) => m.caps.map((c) => ({ m, ...c })));
  const head = (b: (typeof BASES)[number], label: string) => (b === set.basis ? `${label} (normal)` : label);

  return (
    <Shell
      plant={plant}
      active="/capacity"
      title="Capacity (estimate)"
      subtitle={
        d.window.to
          ? `From actual ERP production, ${shortDay(d.window.from)} – ${shortDay(d.window.to)} (last ${set.months} months). A working day is a day with production. The ERP estimate stays, marked "Not confirmed", until the MD confirms the machine with his own figure. Nothing from capacity is used in a card until then.`
          : "No ERP data loaded yet."
      }
    >
      <Panel title="Rule inputs" subtitle={last ? `Last changed by ${last.by}, ${dateTime(last.at)}: ${last.reason}` : "Starting values. The MD can change them here; each change is kept in the change log."}>
        <dl className="flex flex-wrap gap-x-10 gap-y-2 text-body">
          <div>
            <dt className="text-caption text-ink-2">Window</dt>
            <dd className="num font-medium">{set.months} months</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-2">Not enough data under</dt>
            <dd className="num font-medium">{set.minDays} working days</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-2">Normal figure is the</dt>
            <dd className="font-medium">{BASIS_LABEL[set.basis]}</dd>
          </div>
        </dl>
        {isMd && (
          <details className="mt-4">
            <summary className="cursor-pointer text-label text-primary">Change the rule inputs</summary>
            <form action={saveSettings} className="mt-3 grid max-w-3xl gap-3 sm:grid-cols-4">
              <Field label="Window (months)">
                <Input name="months" type="number" min={1} max={24} required defaultValue={set.months} inputMode="numeric" />
              </Field>
              <Field label="Minimum working days">
                <Input name="minDays" type="number" min={1} max={200} required defaultValue={set.minDays} inputMode="numeric" />
              </Field>
              <Field label="Normal figure">
                <Select name="basis" defaultValue={set.basis} className="w-full">
                  {BASES.map((b) => (
                    <option key={b} value={b}>
                      {BASIS_LABEL[b]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason">
                <Input name="reason" required maxLength={500} />
              </Field>
              <div className="sm:col-span-4">
                <Button type="submit" variant="primary">
                  Save rule inputs
                </Button>
              </div>
            </form>
          </details>
        )}
      </Panel>

      <Panel title="Per machine" subtitle="All figures per working day, each with its unit as ERP records it (kg or km). ERP figures are estimates; the capacity in use is the MD's once he confirms.">
        <Table head={["Machine", "Working days used", head("average", "Average"), head("median", "Median"), head("best", "Best day"), "Estimate", "Capacity in use", "MD", ...(isMd ? [""] : [])]}>
          {rows.map(({ m, um, cap, normal, confirm, inUse }) => (
            <tr key={`${m.code}|${um}`} className="align-top">
              <td>
                <div className="font-medium">{m.name}</div>
                <div className="text-caption text-ink-2">
                  {m.series} · {m.plant}
                </div>
              </td>
              <td className="num">{cap.workingDays}</td>
              <td className="num">{cap.enough ? qu(cap.average, um) : "–"}</td>
              <td className="num">{cap.enough ? qu(cap.median, um) : "–"}</td>
              <td className="num whitespace-nowrap">{cap.enough && cap.best ? `${qu(cap.best.qty, um)} on ${shortDay(cap.best.day)}` : "–"}</td>
              <td>{cap.enough ? <Src s="ERP" /> : <Badge tone="neutral">Not enough data</Badge>}</td>
              <td>
                {inUse ? (
                  <>
                    <div className="num font-semibold">{qu(inUse.value, um)}</div>
                    <Badge tone={inUse.basis === "entered" ? "info" : "good"}>{MD_BADGE[inUse.basis] ?? "MD confirmed"}</Badge>
                    {cap.enough && <div className="num text-caption text-ink-2">ERP estimate {qu(normal, um)}</div>}
                  </>
                ) : cap.enough ? (
                  <>
                    <div className="num">{qu(normal, um)}</div>
                    <div className="text-caption text-ink-2">ERP estimate</div>
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td>
                {confirm?.confirmed ? (
                  <div className="max-w-56 text-caption text-ink-2">
                    {confirm.by}, {dateTime(confirm.at)}
                    {confirm.note && <div>Reason: {confirm.note}</div>}
                  </div>
                ) : (
                  <Badge tone="warning">Not confirmed</Badge>
                )}
              </td>
              {isMd && (
                <td>
                  <details>
                    <summary className="cursor-pointer whitespace-nowrap text-label text-primary">{inUse ? "Change" : cap.enough ? "Confirm" : "Enter capacity"}</summary>
                    <form action={confirmMachine} className="mt-2 flex w-60 flex-col gap-2">
                      <input type="hidden" name="machine" value={m.code} />
                      <input type="hidden" name="um" value={um} />
                      {cap.enough ? (
                        <Field label="Capacity to use">
                          <Select name="basis" defaultValue="normal" className="w-full">
                            <option value="normal">
                              Normal ({BASIS_LABEL[set.basis]}): {qu(normal, um)}
                            </option>
                            <option value="best">Best day: {qu(cap.best?.qty, um)}</option>
                            <option value="custom">My own value (enter below)</option>
                          </Select>
                        </Field>
                      ) : (
                        <input type="hidden" name="basis" value="custom" />
                      )}
                      <Field label={cap.enough ? `Own value, ${um} per working day` : `Capacity, ${um} per working day`}>
                        <Input name="value" type="number" step="any" min={0} required={!cap.enough} inputMode="decimal" />
                      </Field>
                      <Field label="Reason">
                        <Input name="note" required maxLength={500} />
                      </Field>
                      <Button type="submit" variant="primary">
                        Confirm
                      </Button>
                    </form>
                    {inUse && (
                      <form action={confirmMachine} className="mt-3 flex w-60 flex-col gap-2 border-t border-line-2 pt-3">
                        <input type="hidden" name="machine" value={m.code} />
                        <input type="hidden" name="um" value={um} />
                        <input type="hidden" name="basis" value="withdraw" />
                        <Field label="Reason for withdrawing">
                          <Input name="note" required maxLength={500} />
                        </Field>
                        <Button type="submit">Withdraw confirmation</Button>
                      </form>
                    )}
                  </details>
                </td>
              )}
            </tr>
          ))}
        </Table>
      </Panel>

      <Panel title="Long shutdowns" subtitle={`More than ${SHUTDOWN_DAYS} days in a row with no production. Kept out of the figures above, which use working days only.`}>
        <ServerTable name="dg-shutdowns" machineCode={plant.toUpperCase()} />
      </Panel>

      <Panel title="Change log" subtitle="Who changed what and when. Nothing is edited or removed: an old value stays here after it is replaced.">
        <ServerTable name="dg-capacity-log" machineCode={plant.toUpperCase()} />
      </Panel>
    </Shell>
  );
}
