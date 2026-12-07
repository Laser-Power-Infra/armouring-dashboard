import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Badge, Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { loadCoil } from "@/lib/factory/entry-data";
import { factoryMe } from "@/lib/factory/me";
import { plantOf } from "@/lib/plant-request";
import { RemoveEntry } from "../../_entry/parts";

export const metadata = { title: "Factory · Coil" };
export const instant = false;

export default async function CoilPage({ params }: PageProps<"/[plant]/factory/steel/[id]">) {
  await connection();
  const plant = await plantOf(params);
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [c, me] = await Promise.all([loadCoil(dbFor(plant), id), factoryMe()]);
  if (!c) notFound();
  const back = `/${plant}/factory/steel`;
  return (
    <FactoryShell plant={plant} page="/steel" title={`Coil ${c.coilNo}`} subtitle={[c.heatNo && `Heat ${c.heatNo}`, c.itemText, c.weightKg != null && `${c.weightKg} kg`, `saved by ${c.savedBy}`].filter(Boolean).join(" · ")} back={{ href: back, label: "Steel to bobbin" }}>
      <Panel id="photos" title="Photos" subtitle={me?.admin && c.costUsd ? `Reading cost: $${c.costUsd.toFixed(3)}` : undefined} glyph="list">
        {c.photos.length ? (
          <div className="flex flex-wrap gap-3">
            {c.photos.map((p) => (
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
      <Panel id="bobbins" title="Bobbins" subtitle="Lot from the Bobbin Log (latest row of each bobbin)." glyph="list">
        <ul className="divide-y divide-line-2">
          {c.bobbins.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 py-2 text-label">
              <span className="num font-medium">{b.bobbinNo}</span>
              {b.weightKg != null && <span className="num text-ink-2">{b.weightKg} kg</span>}
              {b.lotNo ? <span>Lot {b.lotNo}</span> : <Badge tone="warning">Not in the Bobbin Log yet</Badge>}
            </li>
          ))}
          {!c.bobbins.length && <li className="py-2 text-label text-ink-2">No bobbins entered.</li>}
        </ul>
      </Panel>
      <Panel id="spool-lots" title="Spooling lots" subtitle="From the Spooling Production Log › Production Planning: what each lot is wound for." glyph="list">
        {c.spoolLots.length ? (
          <ul className="divide-y divide-line-2">
            {c.spoolLots.map((l) => (
              <li key={l.lotNo} className="flex flex-wrap items-center gap-3 py-2 text-label">
                <span className="font-medium">{l.lotNo}</span>
                <span className="text-ink-2">{[l.cableItem, l.armourSize].filter(Boolean).join(" · ")}</span>
                <span className="num">
                  {l.bobbinsWound} of {l.bobbinsNeeded} bobbins wound
                </span>
                <Badge tone={l.completed ? "good" : "warning"}>{l.completed ? "Complete" : "Open"}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label text-ink-2">No lot of these bobbins is in the Production Planning sheet copy yet.</p>
        )}
      </Panel>
      <Panel id="orders" title="Orders in those lots" subtitle="Club & Run orders of each lot its bobbins went to." glyph="list">
        {c.orders.length ? (
          <ul className="divide-y divide-line-2">
            {c.orders.map((o) => (
              <li key={o.prodOrder} className="flex flex-wrap gap-3 py-2 text-label">
                <Link href={`/${plant}/factory/orders/${encodeURIComponent(o.prodOrder)}?stage=armouring`} className="font-medium text-primary hover:underline">
                  {o.prodOrder}
                </Link>
                <span className="text-ink-2">{[o.lotNo && `Lot ${o.lotNo}`, o.party, o.cable].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label text-ink-2">No order found yet: no bobbin has a lot, or the lot has no Club & Run order.</p>
        )}
      </Panel>
      {me?.can("steel") && (me.email === c.savedBy || me.admin) && <RemoveEntry kind="coil" id={c.id} back={back} />}
    </FactoryShell>
  );
}
