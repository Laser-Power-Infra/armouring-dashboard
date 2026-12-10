import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { pendingPhotos } from "@/lib/factory/entry-data";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import type { SideItem } from "@/lib/nav";
import { plantOf } from "@/lib/plant-request";
import { ReceiptEntry } from "../_entry/parts";

export const metadata = { title: "Factory · Material in" };
export const instant = false;
export const maxDuration = 120; // reading photos takes a while

/** Material in: External (intercompany, bought) and In-house views in the sidebar. Photos → read → check → save, then the list. */
export default async function MaterialPage({ params, searchParams }: PageProps<"/[plant]/factory/material">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const inhouse = sp.view === "inhouse" || sp.tab === "inhouse"; // ?tab= kept for old links
  const point = inhouse ? "material_inhouse" : "material_external";
  const db = dbFor(plant);
  const me = await factoryMe();
  const [pending] = await Promise.all([me?.can("material") ? pendingPhotos(db, point, me.email) : Promise.resolve([])]);
  const initialFilters = typeof sp.erpItem === "string" ? { erpItem: [sp.erpItem] } : undefined;
  const base = `/${plant}/factory/material`;
  const views: SideItem[] = [
    { label: "External", path: "/factory/material", href: base, icon: "inbox", current: !inhouse },
    { label: "In-house", path: "/factory/material", href: `${base}?view=inhouse`, icon: "factory", current: inhouse },
  ];
  return (
    <FactoryShell
      plant={plant}
      page="/material"
      title={inhouse ? "Material in: in-house" : "Material in: external"}
      views={views}
      subtitle={`${inhouse ? "Aluminium, XLPE, PVC and drums made in-house." : "Intercompany and bought material."} Take photos of the invoice, challan or slip and the tags; the reader fills the form; you check and save.`}
    >
      <Panel id="entry" title="New receipt">
        {!me ? <p className="text-label text-ink-2">Sign in to enter material.</p> : me.can("material") ? <ReceiptEntry key={point} plant={plant} point={point} pending={pending} /> : <p className="text-label text-ink-2">{NO_RIGHT("material")}</p>}
      </Panel>
      <Panel id="receipts" title="Received" subtitle="One row per material line. Open a receipt for its photos, the orders that use each item, and to link a line by hand.">
        <ServerTable name={inhouse ? "factory-material-inhouse" : "factory-material-external"} machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
    </FactoryShell>
  );
}
