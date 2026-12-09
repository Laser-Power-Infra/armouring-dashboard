import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart, sum } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowQuotations } from "@/lib/flow/data";
import type { QuotationLine } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Quotations (Business Flow)" };
export const instant = false;

const columns: SortColumn[] = [
  { key: "quotationNo", label: "Quotation no.", kind: "text", href: "/flow/chain" },
  { key: "slno", label: "Line", kind: "number" },
  { key: "heldBy", label: "Held by", kind: "text", filter: true },
  { key: "quotationDate", label: "Date", kind: "date" },
  { key: "client", label: "Client", kind: "text", filter: true },
  { key: "projectName", label: "Project", kind: "text" },
  { key: "itemName", label: "Item", kind: "text" },
  { key: "itemCode", label: "Item code", kind: "text" },
  { key: "um", label: "Unit", kind: "text", filter: true },
  { key: "qty", label: "Qty", kind: "number", format: "num" },
  { key: "rate", label: "Rate (₹)", kind: "number", format: "num" },
  { key: "value", label: "Value (₹)", kind: "number", format: "num" },
  { key: "tenderVrno", label: "Tender (ERP)", kind: "text", href: "/flow/chain" },
  { key: "enquiryNo", label: "ERP enquiry no.", kind: "text" },
  { key: "staffCode", label: "Staff", kind: "text", filter: true },
  { key: "closed", label: "Closed", kind: "text", filter: true },
  { key: "contractNo", label: "Contract no.", kind: "text", href: "/flow/chain" },
  { key: "contractQty", label: "Contract qty", kind: "number", format: "num" },
];

/** Stage 2 – Quotation: ERP quotation lines, each with the contract it became (if any). */
export default async function FlowQuotationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/quotations");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const data: FlowList<QuotationLine> = await flowQuotations();
  const lines = data.rows.filter((q) => inPeriod(q.quotationDate, start));
  const numbers = new Set(lines.map((q) => q.quotationNo));
  const toContract = new Set(lines.filter((q) => q.contractNo).map((q) => q.quotationNo));
  const rows = lines.map((q) => ({ id: `${q.quotationNo}#${q.slno}`, ...q, heldBy: q.heldBy ?? null }));

  return (
    <FlowPage title="Stage 2 · Quotations" subtitle="Quotation lines from the ERP (QTN DUMP). Open a quotation number for its chain: tender, enquiry, contract.">
      <SyncStrip sources={["erpQuotations"]} statuses={data.lastSynced} />
      <div className="flex flex-wrap items-center gap-4">
        <LinkSwitch label="Period" options={periodOptions("/flow/quotations", sp)} current={period} />
        <span className="ml-auto">
          <LanLink app="terminal" />
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Quotations" value={int(numbers.size)} note={`${int(lines.length)} lines`} />
        <Stat label="Quoted value" value={rupees(sum(lines.map((q) => q.value)))} />
        <Stat label="Became a contract" value={int(toContract.size)} />
        <Stat label="No contract yet" value={int(numbers.size - toContract.size)} />
      </div>
      <Panel id="quotations" title="Quotation lines" glyph="list">
        <FlowTable
          label="quotation lines"
          columns={columns}
          rows={rows}
          rowKey="id"
          lan={{ app: "terminal", numberKey: "quotationNo", docsKey: "quotationNo" }}
          defaultSort={{ key: "quotationDate", dir: "desc" }}
          empty="No quotation lines in this period."
        />
      </Panel>
    </FlowPage>
  );
}
