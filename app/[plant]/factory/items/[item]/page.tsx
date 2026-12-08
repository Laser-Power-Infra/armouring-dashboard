import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { FactoryShell } from "@/components/factory/shell";
import { Empty } from "@/components/ui/feedback";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { km } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { mcRequestsForContract } from "@/lib/mail/mc-data";
import { loadItem } from "@/lib/sales/data";
import { parseSchedule, ymd } from "@/lib/sales/pv";
import { parseItemId, READY_TONE } from "@/lib/sales/status";

export const metadata = { title: "Factory · Ordered item" };
export const instant = false;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const d = (v: Date | null) => (v ? ymd(v) : null);
const q = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString("en-IN");

/** One ordered item and its whole chain: enquiry → quotation → party PO → contract → MC → production → inspection → DI → bill. */
export default async function FactoryItemPage({ params }: PageProps<"/[plant]/factory/items/[item]">) {
  await connection();
  const plant = await plantOf(params);
  const id = parseItemId(decode((await params).item));
  if (plant !== "kgp" || !id) notFound();
  const data = await loadItem(dbFor(plant), id.contractNo, id.slno);
  if (!data) notFound();
  const { line, chain, mcDetail, mails, view, plant: orders } = data;
  const unit = line.um ?? "";
  const [mcReqs, bills] = await Promise.all([
    mcRequestsForContract(dbFor(plant), line.contractNo),
    dbFor(plant).saleBillLine.findMany({ where: { contractNo: line.contractNo, itemCode: line.itemCode }, orderBy: { billDate: "desc" } }),
  ]);
  const billed = bills.reduce((a, b) => a + (b.qty ?? 0), 0);
  const foCount = new Set(bills.map((b) => b.foNo).filter(Boolean)).size;
  const billColumns: SortColumn[] = [
    { key: "billNo", label: "Invoice", kind: "text" },
    { key: "date", label: "Date", kind: "date" },
    { key: "qty", label: `Qty (${unit})`, kind: "number", format: "num" },
    { key: "foNo", label: "FO no.", kind: "text", filter: true },
    { key: "transporter", label: "Transporter", kind: "text" },
    { key: "lrNo", label: "LR no.", kind: "text" },
    { key: "truckNo", label: "Truck", kind: "text" },
    { key: "toPlace", label: "To", kind: "text" },
  ];
  const billRows = bills.map((b) => ({ key: String(b.id), billNo: b.billNo, date: d(b.billDate), qty: b.qty, foNo: b.foNo ?? "", transporter: b.transporter, lrNo: b.lrNo, truckNo: b.truckNo, toPlace: b.toPlace }));

  const offerRows = [
    ...chain.offers.map((o) => ({ key: `O|${o.offerNo}|${o.slno}`, kind: "Offer", no: o.offerNo, date: d(o.offerDate), call: d(o.proposeDate), qty: o.qtyOffered, done: o.qtyInspected, left: o.qtyBalance })),
    ...chain.requests.map((r) => ({ key: `R|${r.reqId}`, kind: "Request", no: r.mcNo, date: d(r.requestedAt), call: d(r.proposeDate), qty: r.qty, done: null, left: null })),
  ];

  return (
    <FactoryShell plant={plant} page="/items" title={`${line.contractNo} / ${line.slno}`} subtitle={[line.party, line.itemName].filter(Boolean).join(" · ")} back={{ href: `/${plant}/factory/items`, label: "All ordered items" }}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Status" value={view.status} />
        <Stat label="Inspection call" value={view.nextCall ?? "–"} note={view.callFrom ?? undefined} />
        <Stat label="Ready by call?" value={view.ready} tone={READY_TONE[view.ready] === "critical" ? "critical" : READY_TONE[view.ready] === "warning" ? "warning" : undefined} />
        <Stat label="Ordered" value={q(line.qtyOrdered)} unit={unit} />
        <Stat label="Left to bill" value={q(view.toSupply)} unit={unit} />
        <Stat label="PV" value={view.pv} tone={view.pvCheck ? "warning" : undefined} />
      </div>

      <Panel id="chain" title="Chain" subtitle="From the ERP, through SFG. Read-only." glyph="layers">
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Step label="Enquiry" value={line.enquiryNo} note={d(line.enquiryDate)} />
          <Step label="Our quotation" value={line.quotationNo} note={d(line.quotationDate)} />
          <Step label="Party PO" value={line.poNo} note={d(line.poDate)} />
          <Step label="Contract" value={`${line.contractNo} / ${line.slno}`} note={[d(line.contractDate), line.owner].filter(Boolean).join(" · ")} />
          <Step label="MC (sales order)" value={chain.mcs.map((m) => `${m.mcNo} / ${m.slno}`).join(", ") || null} />
          <Step
            label="Production orders"
            value={
              chain.prodOrders.length ? (
                <span className="flex flex-wrap gap-x-2">
                  {chain.prodOrders.map((p) =>
                    orders.has(p.prodOrder) ? (
                      <Link key={p.prodOrder} href={`/${plant}/factory/orders/${encodeURIComponent(p.prodOrder)}`} className="text-primary hover:underline">
                        {p.prodOrder}
                      </Link>
                    ) : (
                      <span key={p.prodOrder}>{p.prodOrder}</span>
                    ),
                  )}
                </span>
              ) : null
            }
            note={view.stage ? `${view.stage}${view.kmLeft ? ` · ${km(view.kmLeft, 2)} km left` : ""}` : undefined}
          />
          <Step label="Offered / inspected" value={`${q(line.qtyOffered)} / ${q(line.qtyInspected)} ${unit}`} />
          <Step label="DI / billed" value={`${q(line.qtyDi)} / ${q(line.qtyBilled)} ${unit}`} note={chain.inspections.some((i) => i.qtyDiPending > 0) ? `Inspected, DI pending: ${chain.inspections.map((i) => i.inspectionNo).join(", ")}` : undefined} />
        </ol>
      </Panel>

      <Panel id="inspection" title="Inspection calls" subtitle={view.readyNote} glyph="list">
        {offerRows.length ? (
          <SortTable label="inspection calls" columns={OFFER_COLUMNS} rows={offerRows} rowKey="key" defaultSort={{ key: "call", dir: "asc" }} />
        ) : (
          <Empty>No open inspection offer or request in the ERP for this item.</Empty>
        )}
      </Panel>

      <Panel id="pv" title="Price variation" subtitle={view.pvText} glyph="list">
        <dl className="grid gap-x-6 gap-y-3 text-label sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Rate type" value={line.rateType} />
          <Field label="PV code" value={line.pvType} />
          <Field label="PV days" value={line.pvDays == null ? null : String(line.pvDays)} />
          <Field label="Base date" value={line.pvBaseDate} />
          <Field label="Circular" value={line.pvCircular} />
          <Field label="RATE_BASIS_PV (meaning not confirmed)" value={line.pvRateBasis} />
          <Field label="Delivery terms" value={line.deliveryTerms} />
          <Field label="Planned schedule" value={parseSchedule(line.planSchedule).map((s) => `${ymd(s.date)}: ${s.qty}`).join(" · ") || line.planSchedule} />
          <Field label="Schedule end" value={view.scheduleEnd} />
        </dl>
        <p className="mt-3 text-caption text-ink-2">Index month = the month the index date falls in (monthly IEEMA), to be confirmed. The app has no index values yet, so it shows the dates, not the amount.</p>
      </Panel>

      <Panel id="mcs" title="MC lines" subtitle="Stock booked to each MC, and what was offered, inspected, DI'd and billed on it." glyph="list">
        <SortTable
          label="MC lines"
          columns={MC_COLUMNS}
          rows={mcDetail.map((m) => ({ key: `${m.mcNo}|${m.slno}`, mc: `${m.mcNo} / ${m.slno}`, qty: m.qty, stock: m.stock, offered: m.qtyOffered, inspected: m.qtyInspected, di: m.qtyDi, billed: m.qtyBilled }))}
          rowKey="key"
          empty="No open MC line for this item."
        />
      </Panel>

      <Panel id="order-copy" title="Order copy" subtitle="Order-copy mails traced to its production orders." glyph="list">
        {mails.length ? (
          <ul className="divide-y divide-line-2">
            {mails.map((m) => (
              <li key={m.url} className="flex flex-col gap-1 py-2.5">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a href={m.url} target="_blank" rel="noreferrer noopener" className="font-medium text-primary hover:underline">
                    {m.subject}
                  </a>
                  {m.weak && <Badge tone="warning">Weaker match: check</Badge>}
                </span>
                <span className="text-label text-ink-2">{[m.received + " IST", m.sender, m.poNo ? `PO ${m.poNo}` : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No order-copy mail is traced to this item yet.</Empty>
        )}
      </Panel>

      <Panel id="mc-requests" title="MC requests" subtitle="MC mails naming this contract, from the order mailbox, followed through the ERP to the production order." glyph="list">
        {mcReqs.length ? (
          <ul className="divide-y divide-line-2">
            {mcReqs.map((r) => (
              <li key={r.threadId} className="flex flex-wrap items-center gap-3 py-2 text-label">
                <Badge tone={r.status === "Production order raised" ? "good" : r.status === "Requested" ? "critical" : "warning"}>{r.status}</Badge>
                <span className="num text-ink-2">Requested {ymd(r.requestedAt)}{r.approvedAt ? ` · approved ${ymd(r.approvedAt)}` : ""}</span>
                {r.mcNos.length > 0 && <span>MC {r.mcNos.join(", ")}</span>}
                {r.prodOrders.map((p) => (
                  <Link key={p} href={`/${plant}/factory/orders/${encodeURIComponent(p)}`} className="text-primary hover:underline">
                    {p}
                  </Link>
                ))}
                {r.daysWaiting !== null && <span className="text-ink-2">waiting {r.daysWaiting} day(s)</span>}
                <span className="text-ink-2">{r.subject}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label text-ink-2">No MC mail names this contract yet.</p>
        )}
      </Panel>

      <Panel id="invoices" title="Invoices, FO and dispatch" subtitle={`From the sale bill sheet: ${q(billed)} ${unit} invoiced against this line, under ${foCount} freight order(s).`} glyph="list">
        <SortTable label="Invoices" columns={billColumns} rows={billRows} rowKey="key" defaultSort={{ key: "date", dir: "desc" }} empty="No invoice for this line in the sale bill sheet yet." />
      </Panel>
    </FactoryShell>
  );
}

const OFFER_COLUMNS: SortColumn[] = [
  { key: "kind", label: "Kind", kind: "text", filter: true },
  { key: "no", label: "Offer / MC no.", kind: "text" },
  { key: "date", label: "Offered / requested", kind: "date" },
  { key: "call", label: "Inspection date proposed", kind: "date" },
  { key: "qty", label: "Qty", kind: "number", format: "num" },
  { key: "done", label: "Inspected", kind: "number", format: "num" },
  { key: "left", label: "Left to inspect", kind: "number", format: "num" },
];

const MC_COLUMNS: SortColumn[] = [
  { key: "mc", label: "MC", kind: "text" },
  { key: "qty", label: "Qty", kind: "number", format: "num" },
  { key: "stock", label: "Stock", kind: "number", format: "num" },
  { key: "offered", label: "Offered", kind: "number", format: "num" },
  { key: "inspected", label: "Inspected", kind: "number", format: "num" },
  { key: "di", label: "DI", kind: "number", format: "num" },
  { key: "billed", label: "Billed", kind: "number", format: "num" },
];

function Step({ label, value, note }: { label: string; value: ReactNode; note?: string | null }) {
  return (
    <li className="flex flex-col gap-1 rounded-control border border-line-2 px-3 py-2.5">
      <span className="text-caption text-ink-2">{label}</span>
      <span className="num text-label font-medium text-ink">{value ?? <span className="text-ink-3">Not in the ERP</span>}</span>
      {note && <span className="text-caption text-ink-2">{note}</span>}
    </li>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd className="text-ink">{value || <span className="text-ink-3">–</span>}</dd>
    </div>
  );
}
