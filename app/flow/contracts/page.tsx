import { connection } from "next/server";
import type { ContractRow, FlowList } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart, sum } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowContracts } from "@/lib/flow/data";
import { int, km } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { itemId } from "@/lib/sales/status";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Contracts (Business Flow)" };
export const instant = false;

/** The live source for contracts in hand and their progress (Puja, 10-Dec-26). */
const SFG_LABEL = "SFG (live ERP) – contract lines";

const columns: SortColumn[] = [
  { key: "contractNo", label: "Contract no.", kind: "text", href: "/flow/chain" },
  { key: "slno", label: "Line", kind: "number" },
  { key: "heldBy", label: "Held by", kind: "text", filter: true },
  { key: "contractDate", label: "Date", kind: "date" },
  { key: "customerCode", label: "Customer", kind: "text", filter: true },
  { key: "partyOrderNo", label: "LOI / PO no.", kind: "text" },
  { key: "partyOrderDate", label: "LOI / PO date", kind: "date" },
  { key: "itemName", label: "Item", kind: "text" },
  { key: "um", label: "Unit", kind: "text", filter: true },
  { key: "rate", label: "Rate (₹)", kind: "number", format: "num" },
  { key: "value", label: "Value (₹)", kind: "number", format: "num" },
  { key: "contractQty", label: "Contract qty", kind: "number", format: "num" },
  { key: "mcQty", label: "MC", kind: "number", format: "num" },
  { key: "offeredQty", label: "Offered", kind: "number", format: "num" },
  { key: "inspectedQty", label: "Inspected", kind: "number", format: "num" },
  { key: "diQty", label: "DI", kind: "number", format: "num" },
  { key: "billedQty", label: "Billed", kind: "number", format: "num" },
  { key: "cancelledQty", label: "Cancelled", kind: "number", format: "num" },
  { key: "balance", label: "Balance", kind: "number", format: "num" },
  { key: "mails", label: "Mails", kind: "number", href: "/flow/chain", hrefKey: "contractNo" },
  { key: "quotationNo", label: "Quotation no.", kind: "text", href: "/flow/chain" },
  { key: "tenderVrno", label: "Tender (ERP)", kind: "text", href: "/flow/chain" },
  { key: "plantChain", label: "MC → production order", kind: "text", href: "/kgp/factory/items", hrefKey: "itemId" },
];

const round = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : null);

/** Stage 3 – Sales Contract: contract lines from SFG (live ERP), with execution progress per line and its mails. */
export default async function FlowContractsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/contracts");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const data: FlowList<ContractRow> = await flowContracts();
  const lines = data.rows.filter((c) => inPeriod(c.contractDate, start));
  const open = lines.filter((c) => (c.balance ?? 0) > 0);
  const numbers = new Set(lines.map((c) => c.contractNo));
  const kmLines = open.filter((c) => (c.um ?? "").toUpperCase().startsWith("K"));

  const rows = lines.map((c) => ({
    id: itemId(c.contractNo, c.slno),
    contractNo: c.contractNo, slno: c.slno, heldBy: c.heldBy ?? null, contractDate: c.contractDate, customerCode: c.customerCode, partyOrderNo: c.partyOrderNo,
    partyOrderDate: c.partyOrderDate, itemName: c.itemName, um: c.um, rate: c.rate, value: c.value, contractQty: round(c.contractQty), mcQty: round(c.mcQty),
    offeredQty: round(c.offeredQty), inspectedQty: round(c.inspectedQty), diQty: round(c.diQty), billedQty: round(c.billedQty ?? c.invoiceQty),
    cancelledQty: round(c.cancelledQty), balance: round(c.balance), mails: c.mailCount ?? null, quotationNo: c.quotationNo, tenderVrno: c.tenderVrno,
    // The plant's order chain (Factory › Ordered items) holds open lines only.
    itemId: itemId(c.contractNo, c.slno),
    plantChain: (c.balance ?? 0) > 0 ? "Open at Kharagpur" : null,
  }));

  return (
    <FlowPage
      title="Stage 3 · Sales contracts"
      subtitle="Contract lines from SFG (live ERP), with each line's progress: MC, offer, inspection, DI, billed and balance. Open a contract number for its chain and mail trail."
    >
      <SyncStrip sources={["erpContracts", "mailTrail"]} statuses={data.lastSynced} labels={{ erpContracts: SFG_LABEL }} />
      <div className="flex flex-wrap items-center gap-4">
        <LinkSwitch label="Period" options={periodOptions("/flow/contracts", sp)} current={period} />
        <span className="ml-auto">
          <LanLink app="terminal" />
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Contracts" value={int(numbers.size)} note={`${int(lines.length)} lines`} />
        <Stat label="Lines with balance" value={int(open.length)} />
        <Stat label="Balance in km (km lines)" value={km(sum(kmLines.map((c) => c.balance)), 1)} unit="km" />
        <Stat label="Contract value" value={rupees(sum(lines.map((c) => c.value)))} />
      </div>
      <Panel
        id="contracts"
        title="Contract lines"
        subtitle="Quantities in the line's unit. Mails: mails mapped to the order; opens the chain with the mail trail. MC → production order opens the plant's own chain for open lines."
        glyph="list"
      >
        <FlowTable
          label="contract lines"
          columns={columns}
          rows={rows}
          rowKey="id"
          lan={{ app: "terminal", numberKey: "contractNo", docsKey: "contractNo" }}
          defaultSort={{ key: "contractDate", dir: "desc" }}
          empty="No contract lines in this period."
        />
      </Panel>
    </FlowPage>
  );
}
