import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { plantWithTab } from "@/lib/plant-request";
import { plantData } from "@/lib/dhulagori/data";
import { BASES, BASIS_LABEL, SHUTDOWN_DAYS } from "@/lib/dhulagori/capacity";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { CapacityTable } from "./_capacity-table";
import { dateTime, shortDay } from "@/lib/format";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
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

      <Panel title="Per machine" subtitle={`All figures per working day, each with its unit as ERP records it (kg or km). ERP figures are estimates; the capacity in use is the MD's once he confirms. ERP estimate = the normal figure (${BASIS_LABEL[set.basis]}).`}>
        <CapacityTable props={await tableProps({ name: "dg-capacity", machineCode: plant.toUpperCase() })} normalLabel={isMd ? BASIS_LABEL[set.basis] : null} confirm={isMd ? confirmMachine : undefined} />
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
