import { connection } from "next/server";
import { MainNav } from "@/components/dash/main-nav";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { PPC_ORDERS, type PpcRow } from "@/lib/cards/load";
import { plantOf } from "@/lib/plant-request";
import { ServerTable } from "@/components/table/server-table";

// Pending production issue (MD 27-Nov-26): still open in SFG, but over 99% done in SFG (every stage) or ERP (FG produced). Kept out of the plan and the summary card.
export const metadata = { title: "Pending production issue (PPC)" };
export const instant = false;

export default async function PpcPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const s = await db.setting.findUnique({ where: { key: PPC_ORDERS }, select: { value: true } });
  const { at, rows } = (s?.value as { at: string; rows: PpcRow[] } | undefined) ?? { at: null, rows: [] };

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <MainNav plant={plant} active="/ppc" />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-8 sm:px-6">
        <Panel
          id="ppc"
          title="Pending production issue (PPC)"
          subtitle={`Orders still open in SFG but over 99% done: every SFG stage, or FG produced in ERP. Not planned and not on the summary card. SFG pull ${at ?? "–"} · ${rows.length} orders`}
          glyph="list"
        >
          <ServerTable name="ppc-orders" machineCode={plant.toUpperCase()} />
        </Panel>
      </main>
    </>
  );
}
