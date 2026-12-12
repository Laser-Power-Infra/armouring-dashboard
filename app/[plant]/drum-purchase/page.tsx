import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { loadBoard } from "@/lib/drum-purchase/data";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "./_shell";

// Drum purchase, screen 1 (guide 6.2): per flange, the need of the drums still to make on the latest card, stock here
// and at the other plant (transfer before buying), open requisitions, and what is still to arrange, late first. What is
// still to arrange becomes a system indent sent for approval (lib/drum-purchase/auto.ts); indents are never made by hand.
export const metadata = { title: "Drum purchase – Requirement" };
export const instant = false;

export default async function DrumRequirementPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const board = await loadBoard(dp);
  const short = board.rows.filter((r) => r.purchase > 0).length;
  const awaiting = board.rows.reduce((a, r) => a + r.awaitingNos.length, 0);
  const s = board.settings;
  return (
    <DrumShell
      plant={plant}
      title={`Drum purchase · ${PLANT_NAME[dp]}`}
      subtitle={
        <>
          Flanges are matched by flange (diameter × thickness × C), never by drum. Need = drums still to assemble on the latest card × flanges per drum (drum BOM). Stock here and at the other plant is ERP stock; free
          stock at the other plant moves before anything is bought; open requisitions count next. Flanges needed by = first drum ready-by − {s.assemblyDays[dp]} day(s) assembly − {s.receiveDays} day(s) receiving; order by =
          that − delivery days (master, else {s.defaultLead.flange?.days ?? "–"} days per {s.defaultLead.flange?.perQty ?? "order"} + {s.graceDays} days grace).
        </>
      }
      updated={`Card ${board.issue ?? "– (no drum requirement on this plant's cards yet)"} · ERP stock ${board.stockAsOf ? board.stockAsOf.slice(0, 16).replace("T", " ") + " UTC" : "not read yet"}`}
    >
      <Panel id="board" title="Flange requirement" subtitle={`${board.rows.length} flanges · ${short} still to arrange · ${awaiting} system indents awaiting approval (Requisitions)`}>
        <ServerTable name="dp-board" machineCode={dp.toUpperCase()} />
      </Panel>
      {board.missing.length > 0 && (
        <Panel id="wrong-bom" title="Wrong BOM" subtitle="Drums on the card whose flange the drum BOM does not give: not counted above until the BOM is confirmed">
          <ServerTable name="dp-missing" machineCode={dp.toUpperCase()} />
        </Panel>
      )}
    </DrumShell>
  );
}
