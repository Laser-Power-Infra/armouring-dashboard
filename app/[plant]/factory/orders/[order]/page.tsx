import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CuringPanel } from "@/components/factory/curing-panel";
import { FactoryShell } from "@/components/factory/shell";
import { curingForOrders } from "@/lib/curing/source";
import { Empty } from "@/components/ui/feedback";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { LinkTable } from "@/components/factory/link-table";
import { dbFor } from "@/lib/db";
import { loadOrder } from "@/lib/factory/data";
import { mailsForOrder } from "@/lib/mail/data";
import { mcMailsForOrder } from "@/lib/mail/mc-data";
import { bomFlags } from "@/lib/factory/bom-check";
import { orderCosts } from "@/lib/factory/cost-data";
import { bomChangesFor, loadBomChecks } from "@/lib/factory/bom-data";
import { itemsForOrder } from "@/lib/sales/data";
import { samplingForOrder } from "@/lib/factory/sampling-data";
import { NOT_TRACKED, openStage, TONE, type StageView } from "@/lib/factory/stages";
import { dateTime, km } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import type { TableName } from "@/lib/tables/defs";

export const metadata = { title: "Factory · Order" };
export const instant = false;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The order page is run only by its stage bar: the chosen stage (?stage=) is all the page shows below it. */
export default async function FactoryOrderPage({ params, searchParams }: PageProps<"/[plant]/factory/orders/[order]">) {
  await connection();
  const plant = await plantOf(params);
  const prodOrder = decode((await params).order);
  const asked = (await searchParams).stage;
  const kgp = plant === "kgp";
  const [data, mails, items] = await Promise.all([
    loadOrder(dbFor(plant), prodOrder),
    kgp ? mailsForOrder(dbFor(plant), prodOrder) : Promise.resolve([]),
    kgp ? itemsForOrder(dbFor(plant), prodOrder) : Promise.resolve([]),
  ]);
  if (!data) notFound();
  const { order, bar, current, drawings, pulledAt } = data;
  const mcMails = kgp ? await mcMailsForOrder(dbFor(plant), order.prodOrder) : [];
  const cost = kgp ? ((await orderCosts(dbFor(plant), [order.prodOrder]))[0] ?? null) : null;
  const bomCheck = kgp ? ((await loadBomChecks(dbFor(plant), order.prodOrder))[0] ?? null) : null;
  const bomFlagsHere = bomCheck ? bomFlags(bomCheck, bomCheck.contractNo && bomCheck.fgItemCode ? await bomChangesFor(dbFor(plant), [{ contractNo: bomCheck.contractNo, itemCode: bomCheck.fgItemCode }]) : []) : [];
  const sampling = await samplingForOrder(dbFor(plant), order.lotNo);
  const open = openStage(bar, typeof asked === "string" ? asked : undefined);
  const sampled = sampling.find((x) => x.stage === open);
  const sampleStage = ["conductor", "insulation", "inner", "armouring", "outer", "testing"].includes(open);
  const stage = bar.find((s) => s.key === open)!;
  const base = `/${plant}/factory/orders/${encodeURIComponent(order.prodOrder)}`;
  // Every list below is a table scoped to this order (lib/tables/defs-factory-b.ts).
  const scoped = { machineCode: plant.toUpperCase(), scopeKey: order.prodOrder };
  const linked = async (name: TableName, links: Record<string, string>) => <LinkTable {...await tableProps({ name, ...scoped })} links={links} />;

  return (
    <FactoryShell
      plant={plant}
      page="/orders"
      title={`Order ${order.prodOrder}`}
      updated={pulledAt ? dateTime(pulledAt) : "–"}
      back={{ href: `/${plant}/factory/orders`, label: "All orders" }}
    >
      {(order.party || order.cable) && <p className="-mt-4 text-md text-ink-2">{[order.party, order.cable].filter(Boolean).join(" · ")}</p>}
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4 lg:grid-cols-6">
        <Stat label="Current stage" value={current} />
        <Stat label="km left" value={km(data.kmLeft, 2)} unit="km" />
        <Stat label="Size" value={order.sizeSqmm == null ? "–" : String(order.sizeSqmm)} unit="sq mm" />
        <Stat label="Cores" value={order.cores == null ? "–" : String(order.cores)} />
        <Stat label="Insulation" value={order.insulation ?? "–"} />
        <Stat label="Lot" value={order.lotNo ?? "–"} />
      </div>

      <StageBar bar={bar} open={open} base={base} />

      <Panel id="stage" title={stage.label} subtitle={stageSubtitle(stage)}>
        <StageDetail stage={stage} scoped={scoped} />
        {sampleStage && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-label">
            <span className="font-medium text-ink">Cut-section sampling:</span>
            {sampled ? (
              <>
                <Badge tone={sampled.status === "Accepted" ? "good" : sampled.status === "Rejected" ? "critical" : "warning"}>{sampled.status}</Badge>
                <span className="text-ink-2">
                  {sampled.sampled} of {sampled.sample} sampled, {sampled.defective} defective ({sampled.edition})
                </span>
                <Link href={`/${plant}/factory/samples/${sampled.id}`} className="text-primary hover:underline">
                  Open
                </Link>
              </>
            ) : (
              <>
                <span className="text-ink-2">{order.lotNo ? `lot ${order.lotNo} not sampled at this stage yet.` : "the order has no lot yet."}</span>
                {order.lotNo && (
                  <Link href={`/${plant}/factory/samples`} className="text-primary hover:underline">
                    Sample it
                  </Link>
                )}
              </>
            )}
          </p>
        )}
        {stage.key === "insulation" && /XLPE/i.test(order.insulation ?? "") && (
          <div className="mt-4 space-y-2">
            <h3 className="text-label font-medium text-ink">Curing and hot set, as entered in the Curing dashboard</h3>
            <CuringPanel rows={await curingForOrders([order.prodOrder])} prodOrders={[order.prodOrder]} plant={plant} />
          </div>
        )}
        {stage.key === "armouring" && (
          <div className="mt-4 space-y-2">
            <h3 className="text-label font-medium text-ink">Steel coils on this lot&apos;s bobbins</h3>
            <ServerTable name="factory-order-coils" {...scoped} />
          </div>
        )}
      </Panel>

      {kgp && (
        <Panel id="ordered-for" title="Ordered for" subtitle="The contract items this order is made for, traced back to the enquiry. From the ERP, read-only.">
          {items.length ? (
            <ServerTable name="factory-order-items" {...scoped} />
          ) : (
            <Empty>No open contract line in the ERP copy is linked to this order.</Empty>
          )}
        </Panel>
      )}

      <Panel id="order-copy" title="Order copy" subtitle="The customer's order mail this order was traced back to. Read-only from the order mailbox.">
        {mails.length ? (
          await linked("factory-order-mails", { subject: "url" })
        ) : (
          <Empty
            action={
              plant === "kgp" ? (
                <Link href={`/${plant}/factory/mails?match=Unmatched`} className="text-label font-medium text-primary hover:underline">
                  See unmatched mails
                </Link>
              ) : undefined
            }
          >
            {plant === "kgp" ? "No order-copy mail is traced to this order yet." : "Order mails are read for Kharagpur only."}
          </Empty>
        )}
      </Panel>

      {cost && (
        <Panel
          id="cost"
          title="Stage cost"
          subtitle={`RM at FIFO stock prices: fixed on each stage's start day, provisional until then.${cost.saleValue ? ` Contract value Rs ${cost.saleValue.toLocaleString("en-IN")}.` : ""}`}
          aside={<span className="num text-md text-ink-2">So far Rs {cost.soFar.toLocaleString("en-IN")} · in full Rs {cost.full.toLocaleString("en-IN")}{cost.saleValue ? ` · ${cost.rmShare} % of contract` : ""}</span>}
        >
          <ServerTable name="factory-order-cost" {...scoped} />
        </Panel>
      )}

      {bomCheck && (
        <Panel id="bom" title="BOM: MC stage to production" subtitle="The non-chain BOM fixed at MC stage against the chain BOM this order is made with. Weights per unit of the cable.">
          <p className="num mb-3 text-md text-ink">{`MC BOM ${bomCheck.mcBom ?? "–"} → chain BOM ${bomCheck.orderChain ?? "–"}${bomCheck.expectedChain.length ? ` (predefined: ${bomCheck.expectedChain.join(", ")})` : ""}`}</p>
          {bomFlagsHere.length ? (
            <ul className="mb-3 space-y-1 text-label">
              {bomFlagsHere.map((f) => (
                <li key={f.text} className="flex items-start gap-2">
                  <Badge tone={f.tone}>{f.tone === "critical" ? "Flag" : "Check"}</Badge>
                  <span>{f.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-label text-ink-2">Matches the BOM fixed at MC stage.</p>
          )}
          {bomCheck.changed.length > 0 && (
            <ServerTable name="factory-order-bom-moved" {...scoped} />
          )}
        </Panel>
      )}

      {kgp && (
        <Panel id="mc-mails" title="MC mails" subtitle="MC request, approval and MC-no. mails of this order's MCs and contracts (ERP links), from the order mailbox.">
          {mcMails.length ? (
            await linked("factory-order-mc-mails", { subject: "url" })
          ) : (
            <p className="text-label text-ink-2">No MC mail found for this order&apos;s MCs or contracts yet.</p>
          )}
        </Panel>
      )}

      <Panel id="drawings" title="Drawings" subtitle="Linked automatically by FG item code or cable name. Nothing is linked by hand.">
        {drawings.length ? (
          await linked("factory-order-drawings", { title: "url" })
        ) : (
          <Empty
            action={
              <Link href={`/${plant}/factory/drawings`} className="text-label font-medium text-primary hover:underline">
                Add a drawing
              </Link>
            }
          >
            No drawing matches this order&apos;s FG item code or cable yet.
          </Empty>
        )}
      </Panel>
    </FactoryShell>
  );
}

function stageSubtitle(s: StageView) {
  if (s.key === "rm") return `${s.state}. ${NOT_TRACKED.rm} Below: what the order's BOM still needs for the work left, against plant stock.`;
  if (s.net === null) return s.state;
  return `${s.state} · ${km(s.done!, 2)} of ${km(s.net, 2)} km made, from SFG.`;
}

/** The steps of the order, left to right; the open one is marked. Scrolls sideways on a phone. */
function StageBar({ bar, open, base }: { bar: StageView[]; open: string; base: string }) {
  return (
    <nav aria-label="Stages" className="overflow-x-auto">
      <ol className="flex min-w-max gap-1.5">
        {bar.map((s, i) => {
          const on = s.key === open;
          return (
            <li key={s.key} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden className="text-ink-3">→</span>}
              <Link
                href={`${base}?stage=${s.key}`}
                scroll={false}
                aria-current={on ? "step" : undefined}
                className={`flex min-h-16 w-32 flex-col justify-center gap-1 rounded-control border px-3 py-2 ${on ? "border-primary bg-primary-tint" : "border-line-2 bg-surface hover:border-ink-3"}`}
              >
                <span className={`text-label ${on ? "font-semibold text-primary" : "font-medium text-ink"}`}>{s.label}</span>
                <Badge tone={TONE[s.state]}>{s.state}</Badge>
                {s.net !== null && <span className="num text-caption text-ink-2">{`${km(s.done!, 1)} / ${km(s.net, 1)} km`}</span>}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

type Scoped = { machineCode: string; scopeKey: string };

function StageDetail({ stage, scoped }: { stage: StageView; scoped: Scoped }) {
  if (stage.key === "rm")
    return (
      <ServerTable name="factory-order-materials" {...scoped} />
    );
  if (stage.net === null) return <p className="text-body text-ink-2">{NOT_TRACKED[stage.key]}</p>;
  return <ServerTable name="factory-order-lines" {...scoped} initialFilters={{ stage: [stage.label] }} />;
}
