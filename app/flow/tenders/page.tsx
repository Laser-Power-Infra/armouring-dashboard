import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { LanLink, OfficeLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowEnquiries, flowTenders } from "@/lib/flow/data";
import type { EnquiryRow, TenderRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Tenders (Business Flow)" };
export const instant = false;

const NC = "Not connected";
const RESULTS = ["Won", "Lost", "Open"] as const;
const resultOf = (t: TenderRow) => (t.won === true ? "Won" : t.won === false ? "Lost" : "Open");
const yes = (v: string | null | undefined) => !!v && /^\s*y/i.test(v);
/** The Tender Executive Dashboard has something for this tender (else it is not connected yet, or not found there). */
const connected = (t: TenderRow) =>
  [t.aiRelevance, t.approvals, t.assignedTo, t.participation, t.participationReason, t.result, t.emd, t.docketNo, t.ourValue, t.deadline, t.nextAction].some(
    (v) => v !== null && v !== undefined,
  );

/** The tender dashboard's own tabs (baseline (1), "Tender dashboard (Stage 0)"). */
const TABS = [
  { value: "all", label: "All" },
  { value: "pre", label: "Pre participation" },
  { value: "post", label: "Post participation" },
  { value: "not", label: "Not participated" },
  { value: "qtn", label: "Quotation pending" },
  { value: "ai", label: "AI relevance Yes" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const columns: SortColumn[] = [
  { key: "tenderVrno", label: "Tender (ERP)", kind: "text", href: "/flow/chain" },
  { key: "tenderRefNo", label: "Tender ref. no.", kind: "text" },
  { key: "heldBy", label: "Held by", kind: "text", filter: true },
  { key: "vrDate", label: "Date", kind: "date" },
  { key: "customer", label: "Organisation", kind: "text", filter: true },
  { key: "utility", label: "Utility", kind: "text", filter: true },
  { key: "location", label: "Location", kind: "text", filter: true },
  { key: "description", label: "Tender brief", kind: "text" },
  { key: "tenderType", label: "Type", kind: "text", filter: true },
  { key: "deadline", label: "Deadline", kind: "date" },
  { key: "dueDate", label: "Due (ERP)", kind: "date" },
  { key: "bidSubmitted", label: "Bid submitted", kind: "text" },
  { key: "value", label: "Tender value (₹)", kind: "number", format: "num" },
  { key: "minQtnLakh", label: "Min. quote (₹ lakh)", kind: "number", format: "num" },
  { key: "maxQtnLakh", label: "Max. quote (₹ lakh)", kind: "number", format: "num" },
  { key: "aiRelevance", label: "AI relevance", kind: "text", filter: true },
  { key: "app", label: "APP", kind: "text", filter: true },
  { key: "aps", label: "APS", kind: "text", filter: true },
  { key: "apm", label: "APM", kind: "text", filter: true },
  { key: "assignedTo", label: "Assigned to", kind: "text", filter: true },
  { key: "participation", label: "Participation", kind: "text", filter: true, tones: { Pre: "neutral", Post: "good", "Not participated": "neutral" } },
  { key: "participationReason", label: "Reason", kind: "text" },
  { key: "result", label: "Result", kind: "text", filter: true, tones: { Won: "good", Lost: "warning", Open: "neutral" } },
  { key: "ourRank", label: "Our rank", kind: "text", filter: true },
  { key: "ourValue", label: "Our value (₹)", kind: "number", format: "num" },
  { key: "l1", label: "L1", kind: "text" },
  { key: "l2", label: "L2", kind: "text" },
  { key: "diffPct", label: "Difference vs L1 (%)", kind: "number", format: "num" },
  { key: "competitors", label: "Competitors", kind: "text" },
  { key: "emd", label: "EMD", kind: "text" },
  { key: "bg", label: "BG", kind: "text" },
  { key: "utr", label: "UTR", kind: "text" },
  { key: "docketNo", label: "Docket no. (enquiry)", kind: "text", href: "/flow/chain" },
  { key: "contractNo", label: "Contract no.", kind: "text", href: "/flow/chain" },
  { key: "loiPoNo", label: "LOI / PO no.", kind: "text" },
  { key: "nextAction", label: "Next action", kind: "text" },
];

/** Stage 0 – Tender: ERP tenders with the Tender Executive Dashboard's fields. Lost tenders stay for the win/loss review. */
export default async function FlowTendersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/tenders");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const tab: Tab = TABS.find((t) => t.value === one(sp, "tab"))?.value ?? "all";
  const result = one(sp, "result");
  const initialFilters = result && (RESULTS as readonly string[]).includes(result) ? { result } : undefined;

  const [data, enq]: [FlowList<TenderRow>, FlowList<EnquiryRow>] = await Promise.all([flowTenders(), flowEnquiries()]);
  const docketHasQuote = new Map(enq.rows.map((e) => [e.docketNo, !!e.quotationNo]));
  /**
   * Quotation pending (until the tender dashboard sends its own flag): approved at APM, taking part, and its enquiry
   * docket has no quotation no. yet (or there is no docket yet).
   */
  const quotationPending = (t: TenderRow) => yes(t.approvals?.apm) && t.participation !== "Not participated" && !(t.docketNo && docketHasQuote.get(t.docketNo));
  const inTab: Record<Tab, (t: TenderRow) => boolean> = {
    all: () => true,
    pre: (t) => t.participation === "Pre",
    post: (t) => t.participation === "Post",
    not: (t) => t.participation === "Not participated",
    qtn: quotationPending,
    ai: (t) => yes(t.aiRelevance),
  };

  const tenders = data.rows.filter((t) => inPeriod(t.vrDate ?? t.deadline ?? null, start));
  const shown = tenders.filter(inTab[tab]);
  const rows = shown.map((t) => {
    const on = connected(t);
    const nc = <T,>(v: T | null | undefined) => (on ? (v ?? null) : NC);
    const ncNum = (v: number | null | undefined) => (on ? (v ?? null) : null);
    return {
      tenderVrno: t.tenderVrno, kitKey: t.tenderRefNo ?? t.tenderVrno, tenderRefNo: t.tenderRefNo, heldBy: t.heldBy ?? null, vrDate: t.vrDate, customer: t.customer, utility: t.utility,
      location: nc(t.location), description: t.description, tenderType: t.tenderType, deadline: on ? (t.deadline ?? null) : null, dueDate: t.dueDate,
      bidSubmitted: t.bidSubmitted, value: ncNum(t.value), minQtnLakh: t.minQtnLakh, maxQtnLakh: t.maxQtnLakh,
      aiRelevance: nc(t.aiRelevance), app: nc(t.approvals?.app), aps: nc(t.approvals?.aps), apm: nc(t.approvals?.apm), assignedTo: nc(t.assignedTo),
      participation: nc(t.participation), participationReason: nc(t.participationReason), result: resultOf(t),
      ourRank: nc(t.result?.ourRank), ourValue: ncNum(t.ourValue), l1: nc(t.result?.l1), l2: nc(t.result?.l2), diffPct: ncNum(t.diffPct),
      competitors: nc(t.result?.competitors), emd: nc(t.emd?.emd), bg: nc(t.emd?.bg), utr: nc(t.emd?.utr),
      docketNo: t.docketNo ?? null, contractNo: t.contractNo ?? null, loiPoNo: nc(t.loiPoNo), nextAction: nc(t.nextAction),
    };
  });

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
    <FlowPage title="Stage 0 · Tenders" subtitle="ERP tenders with the Tender Executive Dashboard's fields: AI relevance, approvals, participation and result. Lost tenders stay here for the win/loss review.">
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
        glyph="list"
      >
        <FlowTable
          label="tenders"
          columns={columns}
          rows={rows}
          rowKey="tenderVrno"
          lan={{ app: "tenders", numberKey: "tenderRefNo", docsKey: "tenderVrno", kitKey: "kitKey" }}
          defaultSort={{ key: "vrDate", dir: "desc" }}
          initialFilters={initialFilters}
          empty="No tenders here in this period."
        />
      </Panel>
    </FlowPage>
  );
}
