import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { drawingOrderCounts, loadDrawings, matchValues } from "@/lib/factory/data";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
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
  const [drawings, values, me] = await Promise.all([loadDrawings(db), matchValues(db), factoryMe()]);
  const counts = await drawingOrderCounts(db, drawings);
  const rows: DrawingRow[] = drawings.map((d) => ({
    id: d.id,
    title: d.title,
    url: d.url,
    matchOn: MATCH_LABEL[d.matchKind as MatchKind] ?? d.matchKind,
    matchValue: d.matchValue,
    orders: counts.get(d.id) ?? 0,
    addedBy: d.addedBy,
    addedAt: dateTime(d.addedAt),
    canRemove: !!me && (me.admin || (me.email === d.addedBy && me.can("drawings"))),
  }));
  return (
    <FactoryShell plant={plant} page="/drawings" title="Drawings" subtitle="Add a drawing once, by FG item code or cable. It then shows on every order that matches, with no manual linking.">
      <Panel id="add-drawing" title="Add a drawing" subtitle="Only the link is kept. The file stays where it is (Drive, SharePoint)." glyph="list">
        {me && !me.can("drawings") ? <p className="text-label text-ink-2">{NO_RIGHT("drawings")}</p> : <AddDrawing values={values} signedIn={!!me} />}
      </Panel>
      <Panel id="drawing-list" title="Drawings" subtitle={`${rows.length} drawings · ${rows.filter((r) => r.orders === 0).length} match no order right now`} glyph="list">
        <DrawingList rows={rows} />
      </Panel>
    </FactoryShell>
  );
}
