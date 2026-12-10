import { connection } from "next/server";
import { auth } from "@/auth";
import { dbFor } from "@/lib/db";
import { life } from "@/lib/cached";
import { Prisma } from "@/lib/generated/prisma/client";
import { CLUB_COMPARE, CLUB_MASTER } from "@/lib/club/club";
import { ClubRunHeader } from "../_header";
import { AcceptSfgButton } from "../_controls";
import { editClubLot, editClubOrder } from "../actions";
import { ServerTable } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { PageHeader } from "@/components/ui/page-header";
import type { SideItem } from "@/lib/nav";
import { plantOf } from "@/lib/plant-request";
import type { PlantId } from "@/lib/plants";

// Club & Run lots and orders. Kept here once the dashboard is the master; until then, as the sync last stored the sheet.
export const metadata = { title: "Club & Run – Lots & orders" };
export const instant = false;

async function lotsData(plant: PlantId) {
  "use cache: remote";
  life();
  const db = dbFor(plant);
  return Promise.all([
    db.setting.findUnique({ where: { key: CLUB_MASTER } }),
    db.setting.findUnique({ where: { key: CLUB_COMPARE } }),
    db.kgpOrder.findMany({ where: { toConfirm: { not: Prisma.DbNull } }, select: { prodOrder: true, party: true, toConfirm: true }, orderBy: { prodOrder: "asc" } }),
  ]);
}

export default async function ClubRunLotsPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ view?: string | string[] }> }) {
  await connection();
  const plant = await plantOf(params);
  // The actions check the role again: admin = MD's rights, plant = Sent to plant only.
  const [session, [master, compare, toConfirm]] = await Promise.all([auth(), lotsData(plant)]);
  const role = session?.user?.role;
  const isMaster = master?.value === "dashboard";
  const cmp = compare?.value as { at: string; diffs: string[] } | undefined;
  // Lots or orders, picked in the sidebar (user, 10-Dec-26); lots needs no query.
  const view = (await searchParams).view === "orders" ? "orders" : "lots";
  const views: SideItem[] = [
    { label: "Lots", path: "/club-run/lots", href: `/${plant}/club-run/lots`, current: view === "lots" },
    { label: "Orders", path: "/club-run/lots", href: `/${plant}/club-run/lots?view=orders`, current: view === "orders", ...(toConfirm.length ? { badge: toConfirm.length } : {}) },
  ];
  return (
    <>
      <ClubRunHeader plant={plant} active="/lots" views={views} />
      {/* Block flow, not grid: a grid item widens to its table, so the table's own sideways scroll never starts. */}
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader
          title="Lots & orders"
          subtitle={isMaster ? "Kept in the dashboard. SFG refreshes balances and adds new Kharagpur orders every sync." : "Copied from the Club & Run sheet on every sync. Changes here are lost at the next sync."}
        />
        {view === "orders" && toConfirm.length > 0 && (
          <Panel id="to-confirm" title="To confirm" subtitle="SFG figures far from ours. Ours are kept until the MD accepts">
            <ul className="space-y-2">
              {toConfirm.map((o) => (
                <li key={o.prodOrder} className="flex flex-wrap items-center gap-3 text-label">
                  <span className="num">{o.prodOrder}</span>
                  <span className="text-ink-2">{o.party}</span>
                  <span className="num text-ink-2">{Object.entries(o.toConfirm as Record<string, number>).map(([k, v]) => `${k} → ${v}`).join(", ")}</span>
                  {role === "admin" && <AcceptSfgButton prodOrder={o.prodOrder} />}
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {view === "lots" && isMaster && cmp && (
          <Panel id="compare" title="Sheet vs dashboard" subtitle={`Checked ${new Date(cmp.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · ${cmp.diffs.length ? `${cmp.diffs.length} differences` : "all match"}`}>
            {cmp.diffs.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-label">
                {cmp.diffs.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {/* The tables are plant-wide; the machine code only satisfies the shared table API. */}
        {view === "lots" ? (
          <Panel id="lots" title="Lots" subtitle="Clubbed lots in run order, with the MD's approval">
            <ServerTable name="club-lots" machineCode={plant.toUpperCase()} edit={role === "admin" || role === "plant" ? { key: "lotNo", save: editClubLot } : undefined} />
          </Panel>
        ) : (
          <Panel id="orders" title="Orders" subtitle="Every order with its stage balances (from SFG) and lot">
            <ServerTable name="club-orders" machineCode={plant.toUpperCase()} edit={role === "admin" ? { key: "prodOrder", save: editClubOrder } : undefined} />
          </Panel>
        )}
      </main>
    </>
  );
}
