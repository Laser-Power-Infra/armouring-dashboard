import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { drawingOrderCounts, loadDrawings, matchValues } from "@/lib/factory/data";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { plantOf } from "@/lib/plant-request";
import { tableProps } from "@/components/table/server-table";
import { AddDrawing, DrawingList } from "./_parts";

export const metadata = { title: "Factory · Drawings" };
export const instant = false;

/** Drawing links: added once by FG item code or cable, then shown on every matching order without manual linking. */
export default async function FactoryDrawingsPage({ params }: PageProps<"/[plant]/factory/drawings">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [drawings, values, me] = await Promise.all([loadDrawings(db), matchValues(db), factoryMe()]);
  const counts = await drawingOrderCounts(db, drawings);
  return (
    <FactoryShell plant={plant} page="/drawings" title="Drawings" subtitle="Add a drawing once, by FG item code or cable. It then shows on every order that matches, with no manual linking.">
      <Panel id="add-drawing" title="Add a drawing" subtitle="Only the link is kept. The file stays where it is (Drive, SharePoint)." glyph="list">
        {me && !me.can("drawings") ? <p className="text-label text-ink-2">{NO_RIGHT("drawings")}</p> : <AddDrawing values={values} signedIn={!!me} />}
      </Panel>
      <Panel id="drawing-list" title="Drawings" subtitle={`${drawings.length} drawings · ${drawings.filter((d) => !counts.get(d.id)).length} match no order right now`} glyph="list">
        <DrawingList table={await tableProps({ name: "factory-drawings", machineCode: plant.toUpperCase() })} me={me ? { email: me.email, admin: me.admin, drawings: me.can("drawings") } : null} />
      </Panel>
    </FactoryShell>
  );
}
