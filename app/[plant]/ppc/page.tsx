import { connection } from "next/server";
import { MainNav } from "@/components/dash/main-nav";
import { AccountMenu } from "@/components/dash/account-menu";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { PPC_ORDERS, type PpcRow } from "@/lib/cards/load";
import { plantOf } from "@/lib/plant-request";

// Pending production issue (MD 27-Nov-26): still open in SFG, but over 99% done in SFG (every stage) or ERP (FG produced). Kept out of the plan and the summary card.
export const metadata = { title: "Pending production issue (PPC)" };
export const instant = false;

export default async function PpcPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const s = await db.setting.findUnique({ where: { key: PPC_ORDERS }, select: { value: true } });
  const { at, rows } = (s?.value as { at: string; rows: PpcRow[] } | undefined) ?? { at: null, rows: [] };
  const cell = "h-11 border-b border-r border-line-2 px-3";
  const head = "h-9 whitespace-nowrap border-b border-r border-line-2 bg-ground px-3 text-caption font-normal text-ink-2";

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
          <MainNav plant={plant} active="/ppc" />
          <div className="flex items-center gap-2">
            <AccountMenu />
          </div>
        </div>
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-8 sm:px-6">
        <Panel
          id="ppc"
          title="Pending production issue (PPC)"
          subtitle={`Orders still open in SFG but over 99% done: every SFG stage, or FG produced in ERP. Not planned and not on the summary card. SFG pull ${at ?? "–"} · ${rows.length} orders`}
          glyph="list"
        >
          <div className="overflow-x-auto border-l border-t border-line-2">
            <table className="w-full border-separate border-spacing-0 text-left text-label">
              <thead>
                <tr>
                  {["Order", "Customer", "FG item", "SFG lowest stage done %", "ERP FG produced %", "Lot", "Club & Run", "SFG stages still open"].map((h) => (
                    <th key={h} className={head}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.prodOrder}>
                    <td className={`${cell} num whitespace-nowrap`}>{r.prodOrder}</td>
                    <td className={cell}>{r.party ?? "–"}</td>
                    <td className={cell}>{r.fgItem ?? "–"}</td>
                    <td className={`${cell} num text-right`}>{r.lowestPct.toFixed(2)}</td>
                    <td className={`${cell} num text-right`}>{r.erpPct == null ? "–" : r.erpPct.toFixed(2)}</td>
                    <td className={cell}>{r.lot ?? "–"}</td>
                    <td className={cell}>{r.clubStatus ?? "–"}</td>
                    <td className={cell}>{r.left.join(" · ") || "–"}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td className={`${cell} text-ink-2`} colSpan={8}>No orders over 99% done at the last sync.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </main>
    </>
  );
}
