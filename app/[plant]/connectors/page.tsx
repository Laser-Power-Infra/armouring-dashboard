import { connection } from "next/server";
import { MainNav } from "@/components/dash/main-nav";
import { PageHeader } from "@/components/ui/page-header";
import { SettingsSheet } from "@/components/ui/sheet";
import { dbFor } from "@/lib/db";
import { LAST_SYNC_MS } from "@/lib/cards/load";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { MasterButton, SyncButton } from "./sync-button";
import { CLUB_MASTER } from "@/lib/club/club";
import { noSources, PLANTS } from "@/lib/plants";
import { Empty } from "@/components/ui/feedback";
import { plantOf } from "@/lib/plant-request";
import { tableProps } from "@/components/table/server-table";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { ConnectorsTable } from "./_connectors-table";

// Every Google Sheet the sync reads, and when each was last read without error (sync_runs). Admins can sync now.
export const metadata = { title: "Connectors" };
export const instant = false;
// A full sync (all sheets + SFG, no cards) can take a while: same limit as the scheduled job.
export const maxDuration = 300;

export default async function ConnectorsPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [took, session, master] = await Promise.all([
    db.setting.findUnique({ where: { key: LAST_SYNC_MS }, select: { value: true } }),
    auth(),
    db.setting.findUnique({ where: { key: CLUB_MASTER } }),
  ]);
  const isMaster = master?.value === "dashboard";
  const estimateMs = typeof took?.value === "number" ? took.value : null;
  const canSync = can(session?.user, "edit.connections");
  const canMaster = can(session?.user, "edit.settings");
  const sources = !!PLANTS[plant].sources;

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <MainNav plant={plant} active="/connectors" />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader
          title="Connected sheets"
          subtitle={`Google Sheets the sync reads. Last refreshed is the last time a sheet was read without error (IST). The sheets also sync on a schedule${canSync ? "" : "; sign in as the admin or IT to sync now"}.`}
          actions={
            sources &&
            canSync && (
              <>
                <SyncButton estimateMs={estimateMs} />
                {!isMaster && canMaster && (
                  <SettingsSheet title="Club & Run master">
                    <MasterButton />
                  </SettingsSheet>
                )}
              </>
            )
          }
        />
        {sources ? (
          // Read per request (def, not name): a sync shows at once.
          <ConnectorsTable props={await tableProps({ def: MISC_TABLES.connectors, machineCode: plant.toUpperCase() })} />
        ) : (
          <Empty>{noSources(plant)} Its Club &amp; Run is kept in this app.</Empty>
        )}
      </main>
    </>
  );
}
