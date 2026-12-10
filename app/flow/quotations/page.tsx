import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart, sum } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import { flowQuotations } from "@/lib/flow/data";
import type { QuotationLine } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { RULES_STATUS, vaBandsText } from "@/lib/flow/rules";
import { flowProps } from "../_tables";

export const metadata = { title: "Quotations (Business Flow)" };
export const instant = false;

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
  const [table, check] = await Promise.all([flowProps("flow-quotations", { period }), flowProps("flow-costing-check")]);

  const sync = syncHeader(["erpQuotations"], data.lastSynced);

  return (
    <FlowFrame>
      <FlowPage
        title="Stage 2 · Quotations"
        subtitle={<>Quotation lines from the ERP (QTN DUMP). Open a quotation number for its chain: tender, enquiry, contract.{sync.sources}</>}
        updated={sync.updated}
        actions={
          <>
            <LinkSwitch label="Period" options={periodOptions("/flow/quotations", sp)} current={period} />
            <LanLink app="terminal" />
            <FlowViewSwitch />
          </>
        }
      >
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
          <Stat label="Quotations" value={int(numbers.size)} note={`${int(lines.length)} lines`} />
          <Stat label="Quoted value" value={rupees(sum(lines.map((q) => q.value)))} />
          <Stat label="Became a contract" value={int(toContract.size)} />
          <Stat label="No contract yet" value={int(numbers.size - toContract.size)} />
        </div>
        <Panel id="quotations" title="Quotation lines">
          <FlowTable props={table} chain={{ quotationNo: "quotationNo", tenderVrno: "tenderVrno", contractNo: "contractNo" }} lan={{ app: "terminal", numberKey: "quotationNo", docsKey: "quotationNo" }} />
        </Panel>
        <Panel
          id="costing-check"
          title="Costing check – VA band and validity"
          subtitle={`${vaBandsText()}. Validity: firm 15 days, PV 30 days, or what the enquiry asks. Not sent and past validity: recost draft at today's DAILY RM RATES; a sent offer is never touched. ${RULES_STATUS}.`}
        >
          <FlowTable props={check} />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
