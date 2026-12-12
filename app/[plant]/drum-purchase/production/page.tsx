import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { loadProductionCheck } from "@/lib/drum-purchase/production";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";

// Production entry of every drum made (Puja 12-Dec-26): ERP drum production receipts against the flanges issued to drum
// assembly, per flange and day. Matched by flange, never by drum (guide 4.3). Read only on ERP.
export const metadata = { title: "Drum purchase – Production entry" };
export const instant = false;

export default async function DrumProductionPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const check = await loadProductionCheck(dp);
  const code = dp.toUpperCase();
  const sum = (st: string) => Math.round(check.rows.filter((r) => r.status === st).reduce((a, r) => a + r.withoutEntry, 0));
  const missing = sum("Production entry missing");
  const noFlange = -sum("Flanges not issued");
  const other = check.rows.filter((r) => r.status === "Entered at the other plant").length;
  const unmappedDrums = Math.round(check.unmapped.reduce((a, u) => a + u.drums, 0));
  return (
    <DrumShell
      plant={plant}
      title={`Production entry of drums · ${PLANT_NAME[dp]}`}
      subtitle="Every wooden drum assembled takes its flanges out of the store with a production issue and comes into stock with a drum production receipt (ERP STK_MOVEMENT_FY). Per flange and day, drums entered should equal flanges issued ÷ flanges per drum (drum BOM, else 2). A shortfall is drums assembled without a production entry; an excess is drums entered without their flanges issued; when the two plants' differences cancel on a day, the drum was entered in one plant's godown and the flanges issued from the other's."
      updated={check.asOf ? `ERP movements read ${check.asOf.slice(0, 16).replace("T", " ")} UTC (npm run sync:drum-stock)` : "ERP movements not read yet: npm run sync:drum-stock on the LAN"}
    >
      <Panel id="check" title="Drums vs flanges issued, per day" subtitle={`This financial year: about ${missing} drums without a production entry · ${noFlange} drums entered without flanges issued · ${other} days entered at the other plant`}>
        <ServerTable name="dp-production" machineCode={code} initialFilters={{ status: ["Production entry missing", "Flanges not issued", "Entered at the other plant"] }} />
      </Panel>
      {check.unmapped.length > 0 && (
        <Panel id="wrong-bom" title="Wrong BOM" subtitle={`${check.unmapped.length} drum codes (${unmappedDrums} drums entered) whose flange the drum BOM does not give. Where the flanges issued on the days they were made point to one flange, they are counted on it above; Sambhu to confirm the BOM`}>
          <ServerTable name="dp-production-unmapped" machineCode={code} />
        </Panel>
      )}
    </DrumShell>
  );
}
