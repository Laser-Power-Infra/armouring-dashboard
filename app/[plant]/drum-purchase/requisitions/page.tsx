import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { Panel } from "@/components/ui/panel";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dpSettings } from "@/lib/drum-purchase/data";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";
import { NewRequisition, RequisitionTable } from "../_parts";

// Drum purchase, screen 2 (guide 6.2): requisitions (numbers continue from the sheet), with approval. Plan-backed rows
// need one click; extra rows (above the current plan) need a reason. Sanjay and Sambhu approve for now (Puja 12-Dec-26).
export const metadata = { title: "Drum purchase – Requisitions" };
export const instant = false;

export default async function DrumRequisitionsPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const [session, settings, items, notes] = await Promise.all([
    auth(),
    dpSettings(),
    dbFor("kgp").dpItem.findMany({ where: { kind: { in: ["flange", "inner_batten", "outer_batten", "gutka"] } }, select: { name: true }, orderBy: { name: "asc" } }),
    dbFor("kgp").dpRequisition.count({ where: { plant: dp, importNote: { not: null } } }),
  ]);
  const user = session?.user;
  const approver = !!user && (can(user, "approve") || settings.approvers.map((a) => a.toLowerCase()).includes((user.email ?? "").toLowerCase()));
  return (
    <DrumShell
      plant={plant}
      title={`Requisitions · ${PLANT_NAME[dp]}`}
      subtitle={`Imported once from the Drum Requirement sheet (read only), then raised here. Balance = quantity − delivered. "Against plan": open requisitions, oldest first, are plan-backed while they stay within what the plan still needs to buy; the rest is extra. ${settings.autoApprovePlanBacked ? "Plan-backed requisitions approve themselves." : "Approval is by hand for now; plan-backed approval by itself comes later."}`}
      updated={notes ? `${notes} imported rows carry a note to check (Import note column)` : undefined}
    >
      <Panel id="new" title="Raise a requisition">
        {user ? <NewRequisition items={items.map((i) => i.name)} /> : <p className="text-label text-ink-2">Sign in to raise a requisition.</p>}
      </Panel>
      <Panel id="list" title="Requisitions" subtitle={approver ? "You can approve or cancel open rows" : "Approval: Sanjay, Sambhu or the MD"}>
        <RequisitionTable table={await tableProps({ name: "dp-requisitions", machineCode: dp.toUpperCase(), initialFilters: { status: ["PENDING", "(blank)"] } })} approver={approver} />
      </Panel>
    </DrumShell>
  );
}
