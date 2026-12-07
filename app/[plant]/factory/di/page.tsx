import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { loadDiGap } from "@/lib/mail/mc-data";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Inspection to DI" };
export const instant = false;

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** The gap between inspection and DI: inspected lots no DI was asked for, and DI requests waiting for finance or marketing approval. */
export default async function DiPage({ params, searchParams }: PageProps<"/[plant]/factory/di">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const { requests, notRequested, mailsRead, lastMailAt } = await loadDiGap(dbFor(plant));
  const waiting = requests.filter((r) => r.status !== "DI entered");
  const initialFilters = typeof sp.status === "string" ? { status: sp.status } : undefined;
  const reqColumns: SortColumn[] = [
    { key: "refs", label: "Contract / MC / offer / inspection", kind: "text" },
    { key: "status", label: "Status", kind: "text", filter: true, tones: { Requested: "critical", "Finance approved": "warning", "Marketing approved": "warning", Approved: "warning", "DI entered": "good" } },
    { key: "requested", label: "Requested", kind: "text" },
    { key: "finance", label: "Finance approved", kind: "text" },
    { key: "marketing", label: "Marketing approved", kind: "text" },
    { key: "days", label: "Days waiting", kind: "number", format: "num" },
    { key: "subject", label: "Mail subject", kind: "text" },
  ];
  const reqRows = requests.map((r) => ({
    key: r.threadId,
    refs: [...r.contractNos, ...r.mcNos, ...r.offerNos, ...r.inspectionNos].join(", "),
    status: r.status,
    requested: ymd(r.requestedAt),
    finance: ymd(r.financeAt),
    marketing: ymd(r.marketingAt),
    days: r.daysWaiting,
    subject: r.subject,
  }));
  const gapColumns: SortColumn[] = [
    { key: "inspectionNo", label: "Inspection", kind: "text" },
    { key: "date", label: "Inspected", kind: "text" },
    { key: "offerNo", label: "Offer", kind: "text" },
    { key: "mcNo", label: "MC no.", kind: "text" },
    { key: "contractNo", label: "Contract", kind: "text" },
    { key: "itemCode", label: "Item", kind: "text" },
    { key: "qty", label: "Qty awaiting DI", kind: "number", format: "num" },
  ];
  const gapRows = notRequested.map((p) => ({ key: p.inspectionNo + p.itemCode, inspectionNo: p.inspectionNo, date: ymd(p.inspectionDate), offerNo: p.offerNo ?? "", mcNo: p.mcNo ?? "", contractNo: p.contractNo ?? "", itemCode: p.itemCode, qty: p.qtyDiPending }));
  return (
    <FactoryShell plant={plant} page="/di" title="Inspection to DI" subtitle={`DI requests read from the order mailbox (${int(mailsRead)} DI mails, newest ${lastMailAt ? dateTime(lastMailAt) : "–"} IST). A DI needs finance and marketing approval before it is entered.`}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Inspected, DI not requested" value={int(notRequested.length)} tone={notRequested.length ? "critical" : undefined} />
        <Stat label="Waiting for both approvals" value={int(waiting.filter((r) => r.status === "Requested").length)} tone={waiting.some((r) => r.status === "Requested") ? "warning" : undefined} />
        <Stat label="Waiting for one approval" value={int(waiting.filter((r) => r.status === "Finance approved" || r.status === "Marketing approved").length)} />
        <Stat label="Approved, DI not entered" value={int(waiting.filter((r) => r.status === "Approved").length)} />
      </div>
      <Panel id="not-requested" title="Inspected, DI not requested" subtitle="Inspections with DI pending in the ERP and no DI mail naming their inspection, offer, MC or contract." glyph="list">
        <SortTable label="Inspected, DI not requested" columns={gapColumns} rows={gapRows} rowKey="key" defaultSort={{ key: "date", dir: "asc" }} empty="Every inspection with DI pending has a DI request mail." />
      </Panel>
      <Panel id="requests" title="DI requests" subtitle="One row per mail thread: Requested → finance and marketing approval → DI entered (the ERP shows no DI pending on its inspections)." glyph="list">
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="DI requests" columns={reqColumns} rows={reqRows} rowKey="key" initialFilters={initialFilters} defaultSort={{ key: "days", dir: "desc" }} empty="No DI mail read yet. The order-mail job reads them once the mailbox can be read." />
      </Panel>
    </FactoryShell>
  );
}
