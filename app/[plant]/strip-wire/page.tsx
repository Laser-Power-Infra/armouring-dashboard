import { connection } from "next/server";
import { auth } from "@/auth";
import { clubData, cachedPpCounts } from "@/lib/cached";
import { CLEAR_COUNT, stripWireRows } from "@/lib/tables/defs-other";
import { plantWithTab } from "@/lib/plant-request";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
import { ServerTable } from "@/components/table/server-table";
import { setStripWireCount } from "../club-run/actions";

// Poly Park rules PCR-I-01..03: every armoured cable item, its armour from the ERP BOM, and the wire / strip count the
// MD fills. Only the count can be changed here; the armouring machine follows from it (PCR-H).
export const metadata = { title: "Strip-Wire Count" };
export const instant = false;

/** The table's dropdown save: the same action as the form had, which checks the MD's role again. */
async function saveCount(item: string, _column: string, value: string): Promise<string | null> {
  "use server";
  const form = new FormData();
  form.set("item", item);
  form.set("count", value === CLEAR_COUNT ? "" : value);
  return setStripWireCount(form).then(
    () => null,
    (e: unknown) => (e instanceof Error ? e.message : "Could not save."),
  );
}

export default async function StripWirePage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantWithTab(params, "/strip-wire");
  const [d, counts, session] = await Promise.all([clubData(plant), cachedPpCounts(plant), auth()]);
  const items = stripWireRows(d, counts);
  const open = items.filter((i) => !i.count).length;

  return (
    <Shell plant={plant} active="/strip-wire" title="Strip-Wire Count" subtitle="Every armoured cable item still to make. The count of wires or strips is filled by the MD; the armouring machine is decided from it.">
      <Panel title="Armoured cable items" subtitle={`${items.length} items, ${open} without a count. Armour size is read from the ERP BOM.`}>
        <ServerTable name="dg-strip-wire" machineCode={plant.toUpperCase()} edit={session?.user?.role === "admin" ? { key: "item", save: saveCount } : undefined} />
      </Panel>
    </Shell>
  );
}
