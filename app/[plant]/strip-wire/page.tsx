import { connection } from "next/server";
import { auth } from "@/auth";
import { clubData } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { isStock } from "@/lib/club/insight";
import { ppCounts } from "@/lib/club/load";
import { armourText, COUNT_MAX, machineFor } from "@/lib/club/polypark";
import { km } from "@/lib/format";
import { plantWithTab } from "@/lib/plant-request";
import { Shell } from "@/components/dhulagori/shell";
import { Badge, Panel, Table } from "@/components/dhulagori/ui";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { setStripWireCount } from "../club-run/actions";

// Poly Park rules PCR-I-01..03: every armoured cable item, its armour from the ERP BOM, and the wire / strip count the
// MD fills. Only the count can be changed here; the armouring machine follows from it (PCR-H).
export const metadata = { title: "Strip-Wire Count" };
export const instant = false;

export default async function StripWirePage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantWithTab(params, "/strip-wire");
  const [d, counts, session] = await Promise.all([clubData(plant), ppCounts(dbFor(plant)), auth()]);
  const isMd = session?.user?.role === "admin";
  const items = [...Map.groupBy(d.orders.filter((o) => o.cable && !isStock(o)), (o) => o.cable!)]
    .map(([item, orders]) => {
      const ps = orders.map((o) => d.profiles.get(o.prodOrder)!);
      const armour = ps.find((p) => p.pp?.armour)?.pp?.armour ?? null;
      const count = counts[item] ?? null;
      return { item, orders, armour, count, leftKm: ps.reduce((a, p) => a + (p.pp?.armLeftKm ?? 0), 0), machine: armour && count ? machineFor(armour, count) : null };
    })
    .sort((a, b) => Number(!!a.count) - Number(!!b.count) || a.item.localeCompare(b.item, "en", { numeric: true }));
  const open = items.filter((i) => !i.count).length;

  return (
    <Shell plant={plant} active="/strip-wire" title="Strip-Wire Count" subtitle="Every armoured cable item still to make. The count of wires or strips is filled by the MD; the armouring machine is decided from it.">
      <Panel title="Armoured cable items" subtitle={`${items.length} items, ${open} without a count. Armour size is read from the ERP BOM.`}>
        <Table head={["Item", "Armour (ERP BOM)", "Orders", "Left to armour", "Wires / strips", "Armouring machine"]} empty={!items.length && <p className="py-6 text-label text-ink-2">No armoured cable orders loaded yet.</p>}>
          {items.map((i) => (
            <tr key={i.item}>
              <td>{i.item}</td>
              <td>{armourText(i.armour) ?? <Badge tone="warning">Not in the ERP BOM</Badge>}</td>
              <td className="num">{i.orders.length}</td>
              <td className="num">{km(i.leftKm, 2)} km</td>
              <td>
                {isMd ? (
                  <form action={setStripWireCount} className="flex items-center gap-2">
                    <input type="hidden" name="item" value={i.item} />
                    <Select name="count" defaultValue={i.count ?? ""} aria-label={`Wires or strips of ${i.item}`} className="w-24">
                      <option value="">–</option>
                      {Array.from({ length: COUNT_MAX }, (_, n) => (
                        <option key={n + 1} value={n + 1}>
                          {n + 1}
                        </option>
                      ))}
                    </Select>
                    <Button type="submit">Save</Button>
                  </form>
                ) : (
                  <span className="num">{i.count ?? "–"}</span>
                )}
              </td>
              <td>{i.machine ?? (i.count ? <Badge tone="critical">No machine takes it</Badge> : <span className="text-ink-3">after the count</span>)}</td>
            </tr>
          ))}
        </Table>
      </Panel>
    </Shell>
  );
}
