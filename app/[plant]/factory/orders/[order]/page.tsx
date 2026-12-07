import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CuringPanel } from "@/components/factory/curing-panel";
import { FactoryShell } from "@/components/factory/shell";
import { curingForOrders } from "@/lib/curing/source";
import { Empty } from "@/components/ui/feedback";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { loadOrder, type Material } from "@/lib/factory/data";
import { mailsForOrder } from "@/lib/mail/data";
import { mcMailsForOrder } from "@/lib/mail/mc-data";
import { bomFlags } from "@/lib/factory/bom-check";
import { orderCosts } from "@/lib/factory/cost-data";
import { bomChangesFor, loadBomChecks } from "@/lib/factory/bom-data";
import { itemsForOrder } from "@/lib/sales/data";
import { coilsForOrder } from "@/lib/factory/entry-data";
import { samplingForOrder } from "@/lib/factory/sampling-data";
import { itemId } from "@/lib/sales/status";
import { NOT_TRACKED, openStage, TONE, type StageView } from "@/lib/factory/stages";
import { dateTime, km } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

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
  const { order, bar, current, drawings, materials, pulledAt } = data;
  const mcMails = kgp ? await mcMailsForOrder(dbFor(plant), order.prodOrder) : [];
  const cost = kgp ? ((await orderCosts(dbFor(plant), [order.prodOrder]))[0] ?? null) : null;
  const bomCheck = kgp ? ((await loadBomChecks(dbFor(plant), order.prodOrder))[0] ?? null) : null;
  const bomFlagsHere = bomCheck ? bomFlags(bomCheck, bomCheck.contractNo && bomCheck.fgItemCode ? await bomChangesFor(dbFor(plant), [{ contractNo: bomCheck.contractNo, itemCode: bomCheck.fgItemCode }]) : []) : [];
  const [coils, sampling] = await Promise.all([coilsForOrder(dbFor(plant), order.prodOrder, order.lotNo), samplingForOrder(dbFor(plant), order.lotNo)]);
  const open = openStage(bar, typeof asked === "string" ? asked : undefined);
  const sampled = sampling.find((x) => x.stage === open);
  const sampleStage = ["conductor", "insulation", "inner", "armouring", "outer", "testing"].includes(open);
  const stage = bar.find((s) => s.key === open)!;
  const base = `/${plant}/factory/orders/${encodeURIComponent(order.prodOrder)}`;

  return (
    <FactoryShell
      plant={plant}
      page="/orders"
      title={`Order ${order.prodOrder}`}
      subtitle={[order.party, order.cable].filter(Boolean).join(" · ") || undefined}
      back={{ href: `/${plant}/factory/orders`, label: "All orders" }}
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4 lg:grid-cols-6">
        <Stat label="Current stage" value={current} />
        <Stat label="km left" value={km(data.kmLeft, 2)} unit="km" />
        <Stat label="Size" value={order.sizeSqmm == null ? "–" : String(order.sizeSqmm)} unit="sq mm" />
        <Stat label="Cores" value={order.cores == null ? "–" : String(order.cores)} />
        <Stat label="Insulation" value={order.insulation ?? "–"} />
        <Stat label="Lot" value={order.lotNo ?? "–"} />
      </div>

      <StageBar bar={bar} open={open} base={base} />

      <Panel id="stage" title={stage.label} subtitle={stageSubtitle(stage, pulledAt)} glyph="layers">
        <StageDetail stage={stage} materials={materials} />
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
            <p className="text-label font-medium text-ink">Curing and hot set (Curing dashboard)</p>
            <CuringPanel rows={await curingForOrders([order.prodOrder])} />
          </div>
        )}
        {stage.key === "armouring" && (
          <div className="mt-4 space-y-2">
            <p className="text-label font-medium text-ink">Steel coils on this lot&apos;s bobbins</p>
            <SortTable label="steel coils" columns={COIL_COLUMNS(plant)} rows={coils} rowKey="key" defaultSort={{ key: "bobbinNo", dir: "asc" }} empty="No coil entered yet for bobbins wound for this order (Steel to bobbin)." />
          </div>
        )}
      </Panel>

      {kgp && (
        <Panel id="ordered-for" title="Ordered for" subtitle="The contract items this order is made for, traced back to the enquiry. From the ERP, read-only." glyph="layers">
          {items.length ? (
            <ul className="divide-y divide-line-2">
              {items.map((l) => (
                <li key={`${l.contractNo}|${l.slno}`} className="flex flex-col gap-1 py-2.5">
                  <Link href={`/${plant}/factory/items/${encodeURIComponent(itemId(l.contractNo, l.slno))}`} className="font-medium text-primary hover:underline">
                    {`${l.contractNo} / ${l.slno}`}
                  </Link>
                  <span className="text-label text-ink-2">
                    {[l.enquiryNo && `Enquiry ${l.enquiryNo}`, l.quotationNo && `Quotation ${l.quotationNo}`, l.poNo && `PO ${l.poNo}`, `MC ${l.mcNos.join(", ")}`].filter(Boolean).join(" → ")}
                  </span>
                  <span className="text-caption text-ink-2">{[l.party, l.owner && `Marketing: ${l.owner}`].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No open contract line in the ERP copy is linked to this order.</Empty>
          )}
        </Panel>
      )}

      <Panel id="order-copy" title="Order copy" subtitle="The customer's order mail this order was traced back to. Read-only from the order mailbox." glyph="list">
        {mails.length ? (
          <ul className="divide-y divide-line-2">
            {mails.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-2.5">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a href={m.url} target="_blank" rel="noreferrer noopener" className="font-medium text-primary hover:underline">
                    {m.subject}
                  </a>
                  {m.weak && <Badge tone="warning">Weaker match: check</Badge>}
                </span>
                <span className="text-label text-ink-2">
                  {[m.received + " IST", m.sender, m.poNo ? `PO ${m.poNo}` : null, m.files.length ? `Attachments: ${m.files.join(", ")}` : null].filter(Boolean).join(" · ")}
                </span>
                <span className="text-caption text-ink-2">Matched on {m.how}</span>
              </li>
            ))}
          </ul>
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
        <Panel id="cost" title="Stage cost" subtitle={`RM at FIFO stock prices: fixed on each stage's start day, provisional until then. So far Rs ${cost.soFar.toLocaleString("en-IN")}, in full Rs ${cost.full.toLocaleString("en-IN")}${cost.saleValue ? ` against a contract value of Rs ${cost.saleValue.toLocaleString("en-IN")} (${cost.rmShare} %)` : ""}.`} glyph="list">
          <SortTable
            label="Stage cost"
            columns={[
              { key: "stage", label: "Stage", kind: "text" },
              { key: "status", label: "Cost", kind: "text", tones: { Fixed: "good", Provisional: "warning" } },
              { key: "started", label: "Started", kind: "text" },
              { key: "perUnit", label: "Per unit (Rs)", kind: "number", format: "num" },
              { key: "done", label: "Done / qty", kind: "text" },
              { key: "soFar", label: "So far (Rs)", kind: "number", format: "num" },
              { key: "full", label: "In full (Rs)", kind: "number", format: "num" },
              { key: "unpriced", label: "No FIFO price", kind: "text" },
            ]}
            rows={cost.stages.map((s) => ({ key: s.sfgCode, stage: `${s.stage} · ${s.sfgCode}`, status: s.status, started: s.startedOn ? `${s.startedOn.toISOString().slice(0, 10)} (${s.startedFrom === "done_change" ? "first done" : "commitment"})` : "", perUnit: s.perUnit, done: `${s.doneQty} / ${s.netQty}`, soFar: s.soFar, full: s.full, unpriced: s.unpriced.join(", ") }))}
            rowKey="key"
          />
        </Panel>
      )}

      {bomCheck && (
        <Panel id="bom" title="BOM: MC stage to production" subtitle={`MC BOM ${bomCheck.mcBom ?? "–"} (non-chain) → chain BOM ${bomCheck.orderChain ?? "–"}${bomCheck.expectedChain.length ? ` (predefined: ${bomCheck.expectedChain.join(", ")})` : ""}. Weights per unit of the cable.`} glyph="list">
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
            <SortTable
              label="Materials that moved"
              columns={[
                { key: "material", label: "Material", kind: "text" },
                { key: "mc", label: "MC BOM", kind: "number", format: "num" },
                { key: "prod", label: "Production", kind: "number", format: "num" },
                { key: "diff", label: "Change", kind: "number", format: "num" },
              ]}
              rows={bomCheck.changed.map((m) => ({ key: m.materialCode, material: `${m.materialCode} ${m.material}`, mc: m.mc, prod: m.prod, diff: m.diff }))}
              rowKey="key"
              defaultSort={{ key: "diff", dir: "desc" }}
            />
          )}
        </Panel>
      )}

      {kgp && (
        <Panel id="mc-mails" title="MC mails" subtitle="MC request, approval and MC-no. mails of this order's MCs and contracts (ERP links), from the order mailbox." glyph="list">
          {mcMails.length ? (
            <ul className="divide-y divide-line-2">
              {mcMails.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-2 text-label">
                  <Badge tone={m.kind === "mc_reply" ? "good" : m.kind === "approval" ? "good" : "warning"}>{m.kind === "mc_reply" ? "MC no. given" : m.kind === "approval" ? "Approved" : "Request"}</Badge>
                  <span className="num text-ink-2">{dateTime(m.at)}</span>
                  <a href={m.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                    {m.subject}
                  </a>
                  <span className="text-ink-2">{[...m.contractNos, ...m.mcNos].join(" · ")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-label text-ink-2">No MC mail found for this order&apos;s MCs or contracts yet.</p>
          )}
        </Panel>
      )}

      <Panel id="drawings" title="Drawings" subtitle="Linked automatically by FG item code or cable name. Nothing is linked by hand." glyph="list">
        {drawings.length ? (
          <ul className="divide-y divide-line-2">
            {drawings.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <a href={d.url} target="_blank" rel="noreferrer noopener" className="font-medium text-primary hover:underline">
                  {d.title}
                </a>
                <span className="text-label text-ink-2">Linked by {d.via}</span>
              </li>
            ))}
          </ul>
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

function stageSubtitle(s: StageView, pulledAt: Date | null) {
  if (s.net === null) return s.state;
  return `${s.state} · ${km(s.done!, 2)} of ${km(s.net, 2)} km made · SFG pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST`;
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

const LINE_COLUMNS: SortColumn[] = [
  { key: "sfgItem", label: "SFG item", kind: "text" },
  { key: "sfgCode", label: "SFG code", kind: "text" },
  { key: "netQty", label: "Ordered km", kind: "number", format: "km" },
  { key: "doneQty", label: "Made km", kind: "number", format: "km" },
  { key: "balance", label: "Left km", kind: "number", format: "km" },
];

const COIL_COLUMNS = (plant: string): SortColumn[] => [
  { key: "coil", label: "Entry", kind: "text", href: `/${plant}/factory/steel` },
  { key: "coilNo", label: "Coil no.", kind: "text" },
  { key: "heatNo", label: "Heat / lot", kind: "text" },
  { key: "size", label: "Strip / wire", kind: "text", filter: true },
  { key: "bobbinNo", label: "Bobbin", kind: "text" },
  { key: "bobbinKg", label: "Bobbin kg", kind: "number", format: "num" },
];

const MATERIAL_COLUMNS: SortColumn[] = [
  { key: "name", label: "Material", kind: "text" },
  { key: "code", label: "Item code", kind: "text" },
  { key: "kgPerKm", label: "kg per km", kind: "number", format: "num" },
  { key: "needKg", label: "Still needed (kg)", kind: "number", format: "num" },
  { key: "stockKg", label: "Plant stock (kg)", kind: "number", format: "num" },
  { key: "receivedKg", label: "Received in 30 days (kg)", kind: "number", format: "num" },
];

function StageDetail({ stage, materials }: { stage: StageView; materials: Material[] }) {
  if (stage.key === "rm")
    return (
      <div className="space-y-4">
        <p className="text-label text-ink-2">{NOT_TRACKED.rm} Below: what the order&apos;s BOM still needs for the work left, against plant stock.</p>
        <SortTable label="materials" columns={MATERIAL_COLUMNS} rows={materials.map((m) => ({ ...m, kgPerKm: Math.round(m.kgPerKm * 100) / 100 }))} rowKey="code" defaultSort={{ key: "needKg", dir: "desc" }} empty="No BOM lines for the work left on this order." />
      </div>
    );
  if (stage.net === null) return <p className="text-body text-ink-2">{NOT_TRACKED[stage.key]}</p>;
  return (
    <SortTable
      label={`${stage.label} lines`}
      columns={LINE_COLUMNS}
      rows={stage.lines.map((l) => ({ sfgItem: l.sfgItem, sfgCode: l.sfgCode, netQty: l.netQty, doneQty: l.doneQty, balance: l.balance }))}
      rowKey="sfgCode"
      defaultSort={{ key: "balance", dir: "desc" }}
    />
  );
}
