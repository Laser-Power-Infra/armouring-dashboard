import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Badge, Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { SOURCE_LABEL, type Source } from "@/lib/factory/entry";
import { loadReceipt } from "@/lib/factory/entry-data";
import { factoryMe } from "@/lib/factory/me";
import { plantOf } from "@/lib/plant-request";
import { LineItemFix, RemoveEntry } from "../../_entry/parts";

export const metadata = { title: "Factory · Receipt" };
export const instant = false;

export default async function ReceiptPage({ params }: PageProps<"/[plant]/factory/material/[id]">) {
  await connection();
  const plant = await plantOf(params);
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [r, me] = await Promise.all([loadReceipt(dbFor(plant), id), factoryMe()]);
  if (!r) notFound();
  const canEdit = !!me?.can("material");
  const inhouse = r.source === "inhouse";
  const back = `/${plant}/factory/material${inhouse ? "?view=inhouse" : ""}`;
  return (
    <FactoryShell plant={plant} page="/material" title={`Receipt ${r.id}: ${r.docNo}`} back={{ href: back, label: "Material in" }}>
      <p className="-mt-4 text-md text-ink-2">{`${SOURCE_LABEL[r.source as Source] ?? r.source} · ${r.party}${r.docDate ? ` · ${r.docDate.toISOString().slice(0, 10)}` : ""} · saved by ${r.savedBy}`}</p>
      <Panel id="photos" title="Photos" subtitle={me?.admin && r.costUsd ? `Reading cost: $${r.costUsd.toFixed(3)}` : undefined}>
        {r.photos.length ? (
          <div className="flex flex-wrap gap-3">
            {r.photos.map((p) => (
              <a key={p.id} href={`/api/factory/photo/${p.id}?plant=${plant}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo through the app's own route */}
                <img src={`/api/factory/photo/${p.id}?plant=${plant}`} alt={p.name} className="h-40 w-40 rounded-control border border-line-2 object-cover" />
              </a>
            ))}
          </div>
        ) : (
          <p className="text-label text-ink-2">Typed without photos.</p>
        )}
      </Panel>
      <Panel id="lines" title="Lines" subtitle="Each line links to its ERP item, and through the BOM to the open orders that use it.">
        <ul className="divide-y divide-line-2">
          {r.lines.map((l) => (
            <li key={l.id} className="grid gap-3 py-3 lg:grid-cols-3">
              <div className="space-y-1">
                <p className="text-label font-medium text-ink">
                  {l.seq}. {l.itemText}
                </p>
                <p className="num text-label text-ink-2">
                  {[l.qty != null && `${l.qty} ${l.unit ?? ""}`.trim(), l.weightKg != null && `${l.weightKg} kg`, l.lotNo && `Lot ${l.lotNo}`, l.drumCode && `Drum ${l.drumCode}`].filter(Boolean).join(" · ") || "–"}
                </p>
                {l.drumKnown === false && <Badge tone="warning">Drum code not known to Cards 3 and 4</Badge>}
              </div>
              <div>
                {!l.itemCode && <Badge tone="warning">Not linked</Badge>}
                {canEdit ? (
                  <LineItemFix lineId={l.id} code={l.itemCode} name={l.itemName} seed={l.itemText} />
                ) : (
                  l.itemCode && (
                    <p className="text-label text-ink">
                      <span className="num">{l.itemCode}</span>
                      {l.itemName && ` · ${l.itemName}`}
                    </p>
                  )
                )}
                {l.itemCode && <p className="text-caption text-ink-2">Linked by {l.linkedBy === "code" ? "the printed code" : l.linkedBy === "name" ? "its name" : l.linkedBy}</p>}
              </div>
              <div className="text-label">
                <p className="text-caption text-ink-2">Open orders whose BOM uses it</p>
                {l.orders.length ? (
                  <span className="flex flex-wrap gap-x-2">
                    {l.orders.slice(0, 30).map((o) => (
                      <Link key={o} href={`/${plant}/factory/orders/${encodeURIComponent(o)}?stage=rm`} className="text-primary hover:underline">
                        {o}
                      </Link>
                    ))}
                    {l.orders.length > 30 && <span className="text-ink-2">and {l.orders.length - 30} more</span>}
                  </span>
                ) : (
                  <span className="text-ink-2">{l.itemCode ? "None now" : "Link the item first"}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      {r.note && (
        <Panel id="note" title="Note">
          <p className="text-label">{r.note}</p>
        </Panel>
      )}
      {me && canEdit && (me.email === r.savedBy || me.admin) && <RemoveEntry kind="receipt" id={r.id} back={back} />}
    </FactoryShell>
  );
}
