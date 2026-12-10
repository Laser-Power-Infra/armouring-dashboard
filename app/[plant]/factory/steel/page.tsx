import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { pendingPhotos } from "@/lib/factory/entry-data";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { plantOf } from "@/lib/plant-request";
import { CoilEntry, RecheckBobbins } from "../_entry/parts";

export const metadata = { title: "Factory · Steel to bobbin" };
export const instant = false;
export const maxDuration = 120;

export default async function SteelPage({ params, searchParams }: PageProps<"/[plant]/factory/steel">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const me = await factoryMe();
  const canEnter = !!me?.can("steel");
  const [pending] = await Promise.all([me && canEnter ? pendingPhotos(db, "steel_bobbin", me.email) : Promise.resolve([])]);
  const sp = await searchParams;
  const initialFilters = typeof sp.lot === "string" ? { lot: [sp.lot] } : undefined;
  return (
    <FactoryShell plant={plant} page="/steel" title="Steel coil to bobbin" subtitle="Photos of the coil tag and the bobbins; each bobbin finds its lot in the Bobbin Log.">
      <Panel id="entry" title="New coil" glyph="list">
        {!me ? <p className="text-label text-ink-2">Sign in to enter a coil.</p> : canEnter ? <CoilEntry plant={plant} pending={pending} /> : <p className="text-label text-ink-2">{NO_RIGHT("steel")}</p>}
      </Panel>
      <Panel id="coils" title="Coils and bobbins" subtitle="One row per bobbin. Not linked = the bobbin is not in the Bobbin Log yet." glyph="list">
        {canEnter && (
          <div className="mb-3">
            <RecheckBobbins />
          </div>
        )}
        <ServerTable name="factory-steel-coils" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
    </FactoryShell>
  );
}
