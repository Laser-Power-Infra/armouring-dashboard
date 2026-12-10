import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CuringPanel } from "@/components/factory/curing-panel";
import { FactoryShell } from "@/components/factory/shell";
import { curingForOrders } from "@/lib/curing/source";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { limitOf, stageLabel } from "@/lib/factory/sampling";
import { loadStageLot } from "@/lib/factory/sampling-data";
import { plantOf } from "@/lib/plant-request";
import { DrumReadings, LotLimit } from "../_parts";

export const metadata = { title: "Factory · Lot sampling" };
export const instant = false;

export default async function StageLotPage({ params }: PageProps<"/[plant]/factory/samples/[id]">) {
  await connection();
  const plant = await plantOf(params);
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [data, me] = await Promise.all([loadStageLot(dbFor(plant), id), factoryMe()]);
  if (!data) notFound();
  const { lot, checks, orders, verdict, limits } = data;
  const mayEnter = !!me?.can("samples");
  const perLot = checks.filter((c) => c.limit === null && c.kind !== "ok");
  const withLimit = checks.map((c) => ({ ...c, note: (c as { note?: string | null }).note ?? null, useLimit: limitOf(c, limits) }));
  return (
    <FactoryShell plant={plant} page="/samples" title={`Lot ${lot.lotNo} · ${stageLabel(lot.stage)}`} subtitle={`${lot.standard}:${lot.edition} · started by ${lot.startedBy}`} back={{ href: `/${plant}/factory/samples`, label: "Cut-section" }}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Status" value={verdict.status} tone={verdict.status === "Rejected" ? "critical" : verdict.status === "Sampling" ? "warning" : undefined} />
        <Stat label="Sampled" value={`${verdict.sampled} of ${lot.sample}`} />
        <Stat label="Defective" value={String(verdict.defective)} tone={verdict.defective ? "critical" : undefined} />
        <Stat label="Allowed" value={String(lot.accept)} />
        <Stat label="Drums in lot (N)" value={String(lot.drums)} />
        <Stat label="Drums to cut" value={lot.picked.join(", ")} />
      </div>

      {!mayEnter && <p className="text-label text-ink-2">{NO_RIGHT("samples")}</p>}

      {perLot.length > 0 && (
        <Panel id="limits" title="Limits for this lot" subtitle="From the drawing or GTP of the cable. Readings are judged against these." glyph="list">
          {mayEnter ? (
            <div className="space-y-3">
              {perLot.map((c) => (
                <LotLimit key={c.id} lotId={lot.id} check={{ ...c, note: (c as { note?: string | null }).note ?? null }} value={limits[String(c.id)] ?? null} />
              ))}
            </div>
          ) : (
            <ul className="space-y-1 text-label">
              {perLot.map((c) => (
                <li key={c.id}>
                  {c.name} – {c.kind === "min" ? "at least" : "at most"} <span className="num">{limits[String(c.id)] ?? "not set"}</span>
                  {limits[String(c.id)] !== undefined && c.unit ? ` ${c.unit}` : ""}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {checks.length === 0 ? (
        <Panel id="drums" title="Drums" glyph="list">
          <p className="text-label text-ink-2">No checks are in use for this stage in {lot.standard}:{lot.edition}. An admin can switch them on under IS rules.</p>
        </Panel>
      ) : (
        verdict.drums.map((d) => {
          const readings = Object.fromEntries(lot.samples.filter((s) => s.drumNo === d.drumNo).map((s) => [s.checkId, { value: s.value, ok: s.ok, pass: s.pass }]));
          return (
            <Panel key={d.drumNo} id={`drum-${d.drumNo}`} title={`Drum ${d.drumNo}`} subtitle={`${d.done} of ${checks.length} checks entered`} glyph="list">
              <div className="mb-2">{d.failed ? <Badge tone="critical">Defective</Badge> : d.done >= checks.length ? <Badge tone="good">Pass</Badge> : <Badge tone="warning">In progress</Badge>}</div>
              <DrumReadings lotId={lot.id} drumNo={d.drumNo} checks={withLimit} readings={readings} readOnly={!mayEnter} />
            </Panel>
          );
        })
      )}

      {lot.stage === "insulation" && lot.standard === "IS 7098-1" && (
        <Panel id="curing" title="Curing and hot set" subtitle="Sioplas core drums of this lot's orders, from the Curing dashboard. The hot set test is entered there." glyph="list">
          <CuringPanel rows={await curingForOrders(orders.map((o) => o.prodOrder))} prodOrders={orders.map((o) => o.prodOrder)} plant={plant} />
        </Panel>
      )}

      <Panel id="orders" title="Orders in this lot" glyph="list">
        {orders.length ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-label">
            {orders.map((o) => (
              <li key={o.prodOrder}>
                <Link href={`/${plant}/factory/orders/${encodeURIComponent(o.prodOrder)}`} className="font-medium text-primary hover:underline">
                  {o.prodOrder}
                </Link>{" "}
                <span className="text-ink-2">{o.cable}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label text-ink-2">No Club & Run order in this lot now.</p>
        )}
      </Panel>
    </FactoryShell>
  );
}
