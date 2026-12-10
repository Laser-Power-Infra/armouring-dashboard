import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { LanLink, OfficeLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import { flowEnquiries, flowTenders } from "@/lib/flow/data";
import type { EnquiryRow, TenderRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { connected, NC, resultOf, tabOf, TENDER_TABS as TABS, tenderInPeriod, tenderTabs, yes, type TenderTab as Tab } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Tenders (Business Flow)" };
export const instant = false;

const RESULTS = ["Won", "Lost", "Open"] as const;

/** Stage 0 – Tender: ERP tenders with the Tender Executive Dashboard's fields. Lost tenders stay for the win/loss review. */
export default async function FlowTendersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/tenders");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const tab: Tab = tabOf(one(sp, "tab"));
  const result = one(sp, "result");
  const initialFilters = result && (RESULTS as readonly string[]).includes(result) ? { result } : undefined;

  const [data, enq]: [FlowList<TenderRow>, FlowList<EnquiryRow>] = await Promise.all([flowTenders(), flowEnquiries()]);
  const { quotationPending, inTab } = tenderTabs(enq.rows);

  const tenders = data.rows.filter((t) => tenderInPeriod(t, start));
  const shown = tenders.filter(inTab[tab]);
  const table = await flowProps("flow-tenders", { period, tab }, initialFilters);

  const count = (r: string) => shown.filter((t) => resultOf(t) === r).length;
  const notConnected = tenders.filter((t) => !connected(t)).length;
  const ai = tenders.filter((t) => yes(t.aiRelevance));
  const apm = tenders.filter((t) => yes(t.approvals?.apm));
  const link = (o: { tab?: Tab; result?: string }) => {
    const q = new URLSearchParams();
    if (period !== "12m") q.set("period", period);
    const tb = o.tab ?? tab;
    if (tb !== "all") q.set("tab", tb);
    if (o.result) q.set("result", o.result);
    return q.size ? `/flow/tenders?${q}` : "/flow/tenders";
  };

  return (
    <FlowFrame>
      <FlowPage
        title="Stage 0 · Tenders"
        subtitle="ERP tenders with the Tender Executive Dashboard's fields: AI relevance, approvals, participation and result. Lost tenders stay here for the win/loss review."
        actions={<FlowViewSwitch />}
      >
        <SyncStrip sources={["erpTenders", "tenderDashboard", "enquiries"]} statuses={[...data.lastSynced, ...enq.lastSynced]} />
        <div className="flex flex-wrap items-center gap-4">
          <LinkSwitch label="Period" options={periodOptions("/flow/tenders", sp)} current={period} />
          <span className="ml-auto flex flex-wrap gap-x-4 gap-y-1">
            <OfficeLink path="kit" label="Tender kit library" />
            <LanLink app="tenders" />
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="AI relevance yes" value={int(ai.length)} />
          <Stat label="AI relevance yes, unallocated" value={int(ai.filter((t) => !t.assignedTo).length)} tone={ai.some((t) => !t.assignedTo) ? "warning" : undefined} />
          <Stat label="APM yes, allocated" value={int(apm.filter((t) => t.assignedTo).length)} />
          <Stat label="APM yes, unallocated" value={int(apm.filter((t) => !t.assignedTo).length)} tone={apm.some((t) => !t.assignedTo) ? "warning" : undefined} />
          <Stat label="Quotation pending" value={int(tenders.filter(quotationPending).length)} />
          <Stat label="Not connected to tender dashboard" value={int(notConnected)} tone={notConnected ? "warning" : undefined} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <LinkSwitch label="Show" current={tab} options={TABS.map((t) => ({ value: t.value, label: `${t.label} (${int(tenders.filter(inTab[t.value]).length)})`, href: link({ tab: t.value }) }))} />
          <LinkSwitch
            label="Result"
            current={initialFilters?.result ?? "all"}
            options={[{ value: "all", label: "All", href: link({}) }, ...RESULTS.map((r) => ({ value: r, label: `${r} (${int(count(r))})`, href: link({ result: r }) }))]}
          />
        </div>
        <Panel
          id="tenders"
          title={TABS.find((t) => t.value === tab)!.label === "All" ? "Tenders" : `Tenders: ${TABS.find((t) => t.value === tab)!.label}`}
          subtitle={`"${NC}": the Tender Executive Dashboard has no data for that tender yet. Docket no. and contract no. open the chain (enquiry, quotation, contract). Quotation pending: APM yes, taking part, and no quotation no. on its enquiry yet.`}

        >
          <FlowTable
            props={table}
            chain={{ tenderVrno: "tenderVrno", docketNo: "docketNo", contractNo: "contractNo" }}
            lan={{ app: "tenders", numberKey: "tenderRefNo", docsKey: "tenderVrno", kitKey: "kitKey" }}
          />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
