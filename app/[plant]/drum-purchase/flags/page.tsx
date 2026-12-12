import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dpSettings } from "@/lib/drum-purchase/data";
import { FLAG_MAIL_LAST } from "@/lib/drum-purchase/flag-mail";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";

// Wrong drum entries flagged (Puja, 12-Dec-26), both plants: the same lists as the weekly consolidated mail to the MD and
// Sambhu – drums entered at one plant with flanges issued at the other, drums entered without their flanges issued (or a
// BOM that is not 2 per drum), flanges issued with no drum entry, and drum codes with no flange in the drum BOM.
export const metadata = { title: "Drum purchase – Wrong entries" };
export const instant = false;

export default async function DrumFlagsPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const [s, last] = await Promise.all([dpSettings(), dbFor("kgp").setting.findUnique({ where: { key: FLAG_MAIL_LAST } })]);
  const sent = last?.value as { from?: string; to?: string; sentAt?: string; count?: number } | null;
  return (
    <DrumShell
      plant={plant}
      title="Wrong drum entries flagged"
      subtitle="Both plants, from the ERP stock movements (drum production receipts against flanges issued to drum assembly, matched by flange). These lists go every week in one mail to the recipients below; fix the entry in ERP and the line drops off after the next ERP read."
      updated={`Weekly mail to ${s.flagMailTo.join(", ") || "– (no recipients)"} · ${sent?.sentAt ? `last sent ${sent.sentAt.slice(0, 10)} for ${sent.from} to ${sent.to} (${sent.count ?? 0} lines)` : "not sent yet"}`}
    >
      <Panel id="flags" title="Flagged days" subtitle="Entered at the other plant · Flanges not issued (or BOM per drum to confirm) · Production entry missing">
        <ServerTable name="dp-flags" machineCode="ALL" plant={plant} />
      </Panel>
      <Panel id="wrong-bom" title="Wrong BOM" subtitle="Drum codes made this year whose flange the drum BOM does not give: Sambhu to confirm the BOM">
        <ServerTable name="dp-production-unmapped" machineCode="ALL" plant={plant} />
      </Panel>
    </DrumShell>
  );
}
