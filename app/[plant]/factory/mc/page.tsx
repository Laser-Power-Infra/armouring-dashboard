import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { loadMcGap } from "@/lib/mail/mc-data";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · MC to production order" };
export const instant = false;

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** The gap between MC and production order: MC requests from the mailbox, and ERP MCs with no production order yet. */
export default async function McPage({ params, searchParams }: PageProps<"/[plant]/factory/mc">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const { requests, noProdOrder, mailsRead, lastMailAt } = await loadMcGap(dbFor(plant));
  const open = requests.filter((r) => r.status !== "Production order raised");
  const initialFilters = typeof sp.status === "string" ? { status: sp.status } : undefined;
  const reqColumns: SortColumn[] = [
    { key: "contracts", label: "Contract", kind: "text" },
    { key: "status", label: "Status", kind: "text", filter: true, tones: { Requested: "critical", Approved: "warning", "MC issued": "warning", "Production order raised": "good" } },
    { key: "requested", label: "Requested", kind: "date" },
    { key: "approved", label: "Approved", kind: "date" },
    { key: "mcs", label: "MC no.", kind: "text" },
    { key: "prodOrders", label: "Production orders", kind: "text" },
    { key: "days", label: "Days waiting", kind: "number", format: "num" },
    { key: "subject", label: "Mail subject", kind: "text" },
  ];
  const reqRows = requests.map((r) => ({
    key: r.threadId,
    contracts: r.contractNos.join(", "),
    status: r.status,
    requested: ymd(r.requestedAt),
    approved: ymd(r.approvedAt),
    mcs: r.mcNos.join(", "),
    prodOrders: r.prodOrders.join(", "),
    days: r.daysWaiting,
    subject: r.subject,
  }));
  const gapColumns: SortColumn[] = [
    { key: "mcNo", label: "MC no.", kind: "text" },
    { key: "contractNo", label: "Contract", kind: "text" },
    { key: "items", label: "Items", kind: "text" },
  ];
  return (
    <FactoryShell plant={plant} page="/mc" title="MC to production order" subtitle={`MC requests read from the order mailbox (${int(mailsRead)} MC mails, newest ${lastMailAt ? dateTime(lastMailAt) : "–"} IST), followed through the ERP to the production order.`}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Waiting for approval" value={int(open.filter((r) => r.status === "Requested").length)} tone={open.some((r) => r.status === "Requested") ? "critical" : undefined} />
        <Stat label="Approved, no MC yet" value={int(open.filter((r) => r.status === "Approved").length)} tone={open.some((r) => r.status === "Approved") ? "warning" : undefined} />
        <Stat label="MC issued, no production order (mails)" value={int(open.filter((r) => r.status === "MC issued").length)} tone={open.some((r) => r.status === "MC issued") ? "warning" : undefined} />
        <Stat label="ERP MCs with no production order" value={int(noProdOrder.length)} tone={noProdOrder.length ? "warning" : undefined} />
      </div>
      <Panel id="requests" title="MC requests" subtitle="One row per mail thread that names a contract: Requested → Approved → MC issued → Production order raised. The mail's kind is read from its words; check it in the mailbox." glyph="list">
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="MC requests" columns={reqColumns} rows={reqRows} rowKey="key" initialFilters={initialFilters} defaultSort={{ key: "days", dir: "desc" }} empty="No MC mail read yet. The order-mail job reads them once the mailbox can be read." />
      </Panel>
      <Panel id="no-prod-order" title="MCs with no production order" subtitle="Open MCs in the ERP with no production order raised against them yet." glyph="list">
        <SortTable label="MCs with no production order" columns={gapColumns} rows={noProdOrder.map((m) => ({ key: m.mcNo, ...m, contractNo: m.contractNo ?? "" }))} rowKey="key" defaultSort={{ key: "mcNo", dir: "asc" }} empty="Every open MC has a production order." />
      </Panel>
    </FactoryShell>
  );
}
