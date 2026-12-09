import { connection } from "next/server";
import type { FlowProfitData, ProfitBy } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { fyChoices, fyOf, isFy } from "@/components/flow/fy";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { PROFIT_ORDER, PROFIT_TONES } from "@/components/flow/words";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowProfit } from "@/lib/flow/data";
import { int } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Profit by order (Business Flow)" };
export const instant = false;

const BY: { value: ProfitBy; label: string }[] = [
  { value: "contract", label: "Contract" },
  { value: "party", label: "Party" },
  { value: "tender", label: "Tender" },
  { value: "item", label: "Item" },
];
/** Worst first: losses, then below threshold, then the ones we cannot judge yet, then enough profit. */
const RANK: Record<string, number> = { Loss: 0, "Below threshold": 1, "Cost incomplete": 2, "Threshold not set – MD to give": 3, "No revenue": 4, "Enough profit": 5 };
const r1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
const r0 = (v: number | null) => (v === null ? null : Math.round(v));

/** Goal (user, 10-Dec-26): which business done in the year actually yielded enough profit. */
export default async function FlowProfitPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/profit");
  const sp = await searchParams;
  const fy = isFy(one(sp, "fy")) ? one(sp, "fy")! : fyOf();
  const by: ProfitBy = BY.find((b) => b.value === one(sp, "by"))?.value ?? "contract";
  const status = one(sp, "status");
  const initialFilters = status && PROFIT_ORDER.includes(status) ? { status } : undefined;
  const data: FlowProfitData = await flowProfit({ fy, by });

  const sorted = [...data.rows].sort((a, b) => (RANK[a.status] ?? 2) - (RANK[b.status] ?? 2) || (a.margin ?? Infinity) - (b.margin ?? Infinity));
  const rows = sorted.map((r) => ({
    key: r.key,
    label: r.label,
    revenue: r0(r.revenue),
    rmCost: r0(r.rmCost),
    freight: r0(r.freight),
    margin: r0(r.margin),
    marginPct: r1(r.marginPct),
    quotedMarginPct: r1(r.quotedMarginPct),
    vsQuoted: r.marginPct !== null && r.quotedMarginPct !== null ? r1(r.marginPct - r.quotedMarginPct) : null,
    coveragePct: r1(r.coveragePct),
    status: r.status,
    sources: r.sources.map((x) => x.text || x.ref).join(" · ") || null,
  }));

  const judged = data.rows.filter((r) => r.status !== "Cost incomplete" && r.margin !== null);
  const judgedRevenue = judged.reduce((a, r) => a + r.revenue, 0);
  const judgedMargin = judged.reduce((a, r) => a + (r.margin ?? 0), 0);
  const count = (s: string) => data.rows.filter((r) => r.status === s).length;
  const link = (o: { fy?: string; by?: ProfitBy }) => {
    const q = new URLSearchParams();
    const f = o.fy ?? fy;
    const b = o.by ?? by;
    if (f !== fyOf()) q.set("fy", f);
    if (b !== "contract") q.set("by", b);
    if (initialFilters) q.set("status", initialFilters.status);
    return q.size ? `/flow/profit?${q}` : "/flow/profit";
  };
  const byLabel = BY.find((b) => b.value === by)!.label;

  const columns: SortColumn[] = [
    { key: "label", label: byLabel, kind: "text", href: "/flow/chain", hrefKey: "key" },
    { key: "status", label: "Status", kind: "text", filter: true, tones: PROFIT_TONES },
    { key: "revenue", label: "Revenue (₹)", kind: "number", format: "num" },
    { key: "rmCost", label: "RM cost (₹)", kind: "number", format: "num" },
    { key: "freight", label: "Freight (₹)", kind: "number", format: "num" },
    { key: "margin", label: "Gross margin (₹)", kind: "number", format: "num" },
    { key: "marginPct", label: "Gross margin %", kind: "number", format: "num" },
    { key: "quotedMarginPct", label: "Quoted margin %", kind: "number", format: "num" },
    { key: "vsQuoted", label: "Actual vs quoted (% points)", kind: "number", format: "num" },
    { key: "coveragePct", label: "Cost coverage %", kind: "number", format: "num" },
    { key: "sources", label: "Sources", kind: "text" },
  ];

  return (
    <FlowPage title="Profit by order" subtitle="Which business done in the year yielded enough profit: revenue billed against the costs known so far. Worst first. Open a row for its bills and stage costs.">
      <SyncStrip sources={["erpContracts", "erpQuotations"]} statuses={data.lastSynced} labels={{ erpContracts: "SFG (live ERP) – contract lines and bills" }} />
      <div className="flex flex-wrap items-center gap-4">
        <LinkSwitch label="Year (Apr–Mar)" options={fyChoices().map((f) => ({ value: f, label: f, href: link({ fy: f }) }))} current={fy} />
        <LinkSwitch label="Group by" options={BY.map((b) => ({ value: b.value, label: b.label, href: link({ by: b.value }) }))} current={by} />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Revenue" value={rupees(data.rows.reduce((a, r) => a + r.revenue, 0))} />
        <Stat label="Gross margin (cost complete)" value={rupees(judgedMargin)} note={judgedRevenue ? `${(Math.round((judgedMargin / judgedRevenue) * 1000) / 10).toLocaleString("en-IN")}% of their revenue` : "No order with complete cost yet"} />
        <Stat label="Enough profit" value={int(count("Enough profit"))} />
        <Stat label="Below threshold" value={int(count("Below threshold"))} tone={count("Below threshold") ? "warning" : undefined} />
        <Stat label="Loss" value={int(count("Loss"))} tone={count("Loss") ? "critical" : undefined} />
        <Stat label="Cost incomplete" value={int(count("Cost incomplete"))} note="Not judged: too little cost known" />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-label">
        <span className="text-ink-2">Profit threshold:</span>
        {data.threshold === null ? <Badge tone="warning">Not set – MD to give</Badge> : <span className="font-semibold">gross margin at least {data.threshold}%</span>}
        <span className="text-ink-2">· Conversion cost (machine, labour, power): not connected yet, so gross margin here is before conversion cost.</span>
      </div>
      <Panel id="profit" title={`By ${byLabel.toLowerCase()}, FY ${fy}`} subtitle="Cost coverage: the share of the expected cost that is known. A low coverage reads “Cost incomplete”, never profit." glyph="chart">
        <FlowTable label="orders" columns={columns} rows={rows} rowKey="key" initialFilters={initialFilters} empty={`Nothing billed in FY ${fy} yet.`} />
      </Panel>
    </FlowPage>
  );
}
