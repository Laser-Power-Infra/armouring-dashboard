import { connection } from "next/server";
import { auth } from "@/auth";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { drawingOrderCounts, loadDrawings, matchValues } from "@/lib/factory/data";
import { MATCH_LABEL, type MatchKind } from "@/lib/factory/stages";
import { dateTime } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { AddDrawing, DrawingList, type DrawingRow } from "./_parts";

export const metadata = { title: "Factory · Drawings" };
export const instant = false;

/** Drawing links: added once by FG item code or cable, then shown on every matching order without manual linking. */
export default async function FactoryDrawingsPage({ params }: PageProps<"/[plant]/factory/drawings">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [drawings, values, session] = await Promise.all([loadDrawings(db), matchValues(db), auth()]);
  const counts = await drawingOrderCounts(db, drawings);
  const user = session?.user;
  const rows: DrawingRow[] = drawings.map((d) => ({
    id: d.id,
    title: d.title,
    url: d.url,
    matchOn: MATCH_LABEL[d.matchKind as MatchKind] ?? d.matchKind,
    matchValue: d.matchValue,
    orders: counts.get(d.id) ?? 0,
    addedBy: d.addedBy,
    addedAt: dateTime(d.addedAt),
    canRemove: !!user?.email && (user.role === "admin" || user.email === d.addedBy),
  }));
  return (
    <FactoryShell plant={plant} page="/drawings" title="Drawings" subtitle="Add a drawing once, by FG item code or cable. It then shows on every order that matches, with no manual linking.">
      <Panel id="add-drawing" title="Add a drawing" subtitle="Only the link is kept. The file stays where it is (Drive, SharePoint)." glyph="list">
        <AddDrawing values={values} signedIn={!!user?.email} />
      </Panel>
      <Panel id="drawing-list" title="Drawings" subtitle={`${rows.length} drawings · ${rows.filter((r) => r.orders === 0).length} match no order right now`} glyph="list">
        <DrawingList rows={rows} />
      </Panel>
    </FactoryShell>
  );
}
