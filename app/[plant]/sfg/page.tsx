import Link from "next/link";
import { connection } from "next/server";
import { MainNav } from "@/components/dash/main-nav";
import { ServerTable } from "@/components/table/server-table";
import { Empty } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/panel";
import { getTableEnv } from "@/lib/dashboard/data";
import { db } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { SFG_PREFIX, sfgDef } from "@/lib/tables/sfg";
import { canSeeSfg } from "@/lib/tables/sfg-access";

// The SFG tables as scripts/sfg-sync.ts last copied them (schema "sfg"): the list, then one table, a page at a time from the database.
export const metadata = { title: "SFG tables" };
export const instant = false;

type Source = { name: string; title: string | null; rows: number; fileAt: Date };

export default async function SfgPage({ params, searchParams }: PageProps<"/[plant]/sfg">) {
  await connection();
  const plant = await plantOf(params);
  const [{ t }, allowed] = await Promise.all([searchParams, canSeeSfg()]);
  // No schema "sfg" until the sync has run once: that reads as an empty list.
  const sources = allowed
    ? await db.$queryRaw<Source[]>`SELECT name, title, rows, file_at AS "fileAt" FROM sfg._sources ORDER BY coalesce(title, name)`.catch(() => [] as Source[])
    : [];
  const picked = typeof t === "string" ? sources.find((s) => s.name === t) : undefined;
  const cell = "h-11 border-b border-r border-line-2 px-3";
  const head = "h-9 whitespace-nowrap border-b border-r border-line-2 bg-ground px-3 text-caption font-normal text-ink-2";

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <MainNav plant={plant} active="/sfg" />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-8 sm:px-6">
        {!allowed ? (
          <Panel id="sfg" title="SFG tables" glyph="list">
            <Empty>Sign in as an admin to see the SFG tables.</Empty>
          </Panel>
        ) : picked ? (
          <SfgTable plant={plant} source={picked} />
        ) : (
          <Panel id="sfg" title="SFG tables" subtitle="Copied from the SFG Data API by the SFG sync. Loaded in SFG is when SFG last filled the table (IST)." glyph="list">
            {sources.length ? (
              <div className="overflow-x-auto border-l border-t border-line-2">
                <table className="w-full border-separate border-spacing-0 text-left text-label">
                  <thead>
                    <tr>
                      <th className={head}>Table</th>
                      <th className={head}>Name in SFG</th>
                      <th className={`${head} text-right`}>Rows</th>
                      <th className={`${head} text-right`}>Loaded in SFG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((s) => (
                      <tr key={s.name} className="hover:bg-ground">
                        <td className={cell}>
                          <Link href={`/${plant}/sfg?t=${encodeURIComponent(s.name)}`} className="font-medium text-primary hover:underline">
                            {s.title ?? s.name}
                          </Link>
                        </td>
                        <td className={`${cell} text-ink-2`}>{s.name}</td>
                        <td className={`${cell} num text-right`}>{int(s.rows)}</td>
                        <td className={`${cell} num whitespace-nowrap text-right`}>{dateTime(s.fileAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No SFG table has been copied yet. Run the SFG sync (scripts/sfg-sync.ts).</Empty>
            )}
          </Panel>
        )}
      </main>
    </>
  );
}

async function SfgTable({ plant, source }: { plant: string; source: Source }) {
  const machine = plant.toUpperCase();
  const env = await getTableEnv(machine);
  const def = await sfgDef(SFG_PREFIX + source.name, env.client);
  return (
    <Panel id="sfg" title={source.title ?? source.name} subtitle={`${source.name} · ${int(source.rows)} rows · loaded in SFG ${dateTime(source.fileAt)}`} glyph="list">
      <p className="mb-4">
        <Link href={`/${plant}/sfg`} className="text-label font-medium text-primary hover:underline">
          All SFG tables
        </Link>
      </p>
      {def ? (
        <ServerTable def={def} machineCode={machine} />
      ) : (
        // A table SFG holds with no row has no column here either.
        <Empty>No rows.</Empty>
      )}
    </Panel>
  );
}
