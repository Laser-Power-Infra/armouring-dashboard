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
import { SettingsSheet } from "@/components/ui/sheet";
import type { SideItem } from "@/lib/nav";
import { confirmMachine, saveSettings } from "../_dhulagori-actions";

export const metadata = { title: "Capacity" };
export const instant = false;

const VIEWS = [
  { key: "machines", label: "Per machine" },
  { key: "shutdowns", label: "Long shutdowns" },
  { key: "log", label: "Change log" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default async function CapacityPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ view?: string | string[] }> }) {
  await connection();
  const [plant, d, session, last, sp] = await Promise.all([plantWithTab(params, "/capacity"), plantData(), auth(), db.dgCapacitySetting.findFirst({ orderBy: { at: "desc" } }), searchParams]);
  const isMd = session?.user?.role === "admin";
  const set = d.settings;
  // One table at a time, picked in the sidebar (user, 10-Dec-26); per machine needs no query.
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "machines";
  const views: SideItem[] = VIEWS.map((v) => ({ label: v.label, path: "/capacity", href: `/${plant}/capacity${v.key === "machines" ? "" : `?view=${v.key}`}`, current: v.key === view }));
  const inputs = `Rule inputs: ${set.months}-month window, not enough data under ${set.minDays} working days, normal figure is the ${BASIS_LABEL[set.basis]}.`;

  return (
    <Shell
      plant={plant}
      active="/capacity"
      title="Capacity (estimate)"
      views={views}
      subtitle={
        d.window.to
          ? `From actual ERP production, ${shortDay(d.window.from)} – ${shortDay(d.window.to)}. A working day is a day with production. The ERP estimate stays "Not confirmed" until the MD confirms the machine with his own figure; nothing from capacity is used in a card until then. ${inputs}`
          : `No ERP data loaded yet. ${inputs}`
      }
      actions={
        isMd && (
          <SettingsSheet title="Capacity rule inputs">
            <p className="text-md text-ink-2">{last ? `Last changed by ${last.by}, ${dateTime(last.at)}: ${last.reason}` : "Starting values. Each change is kept in the change log."}</p>
            <form action={saveSettings} className="grid gap-4">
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
              <div>
                <Button type="submit" variant="primary">
                  Save rule inputs
                </Button>
              </div>
            </form>
          </SettingsSheet>
        )
      }
    >
      {view === "machines" && (
        <Panel title="Per machine" subtitle={`All figures per working day, each with its unit as ERP records it (kg or km). ERP figures are estimates; the capacity in use is the MD's once he confirms. ERP estimate = the normal figure (${BASIS_LABEL[set.basis]}).`}>
          <CapacityTable props={await tableProps({ name: "dg-capacity", machineCode: plant.toUpperCase() })} normalLabel={isMd ? BASIS_LABEL[set.basis] : null} confirm={isMd ? confirmMachine : undefined} />
        </Panel>
      )}

      {view === "shutdowns" && (
        <Panel title="Long shutdowns" subtitle={`More than ${SHUTDOWN_DAYS} days in a row with no production. Kept out of the capacity figures, which use working days only.`}>
          <ServerTable name="dg-shutdowns" machineCode={plant.toUpperCase()} />
        </Panel>
      )}

      {view === "log" && (
        <Panel title="Change log" subtitle="Who changed what and when. Nothing is edited or removed: an old value stays here after it is replaced.">
          <ServerTable name="dg-capacity-log" machineCode={plant.toUpperCase()} />
        </Panel>
      )}
    </Shell>
  );
}
