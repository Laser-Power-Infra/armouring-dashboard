import { connection } from "next/server";
import type { FlowProfitData, ProfitBy } from "@/components/flow/data-shapes";
import { fyChoices, fyOf, isFy } from "@/components/flow/fy";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { PROFIT_ORDER } from "@/components/flow/words";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { flowProfit } from "@/lib/flow/data";
import { int } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { PROFIT_BY as BY } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Profit by order (Business Flow)" };
export const instant = false;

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

  const table = await flowProps(`flow-profit-${by}`, { fy }, initialFilters);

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
  const sync = syncHeader(["erpContracts", "erpQuotations"], data.lastSynced, { erpContracts: "SFG (live ERP) – contract lines and bills" });
  // Group by is the page's view: sidebar sub-items under Profit by order (user, 10-Dec-26).
  const views = BY.map((b) => ({ label: `By ${b.label.toLowerCase()}`, path: "/flow/profit", abs: true, href: link({ by: b.value }), current: b.value === by }));

  return (
    <FlowFrame side={{ "/flow/profit": { children: views } }}>
      <FlowPage
        title="Profit by order"
        subtitle={
          <>
            Which business done in the year yielded enough profit: revenue billed against the costs known so far. Worst first. Open a row for its bills and stage costs.
            Conversion cost (machine, labour, power) is not connected yet, so gross margin here is before conversion cost.{sync.sources}
          </>
        }
        updated={sync.updated}
        actions={
          <>
            <LinkSwitch label="Year (Apr–Mar)" options={fyChoices().map((f) => ({ value: f, label: f, href: link({ fy: f }) }))} current={fy} />
            <FlowViewSwitch />
          </>
        }
      >
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Revenue" value={rupees(data.rows.reduce((a, r) => a + r.revenue, 0))} />
          <Stat label="Gross margin (cost complete)" value={rupees(judgedMargin)} note={judgedRevenue ? `${(Math.round((judgedMargin / judgedRevenue) * 1000) / 10).toLocaleString("en-IN")}% of their revenue` : "No order with complete cost yet"} />
          <Stat label="Enough profit" value={int(count("Enough profit"))} />
          <Stat label="Below threshold" value={int(count("Below threshold"))} tone={count("Below threshold") ? "warning" : undefined} />
          <Stat label="Loss" value={int(count("Loss"))} tone={count("Loss") ? "critical" : undefined} />
          <Stat label="Cost incomplete" value={int(count("Cost incomplete"))} note="Not judged: too little cost known" />
        </div>
        <Panel
          id="profit"
          title={`By ${byLabel.toLowerCase()}, FY ${fy}`}
          subtitle="Cost coverage: the share of the expected cost that is known. A low coverage reads “Cost incomplete”, never profit."
          aside={
            <span className="flex items-center gap-2 text-label text-ink-2">
              Threshold
              {data.threshold === null ? <Badge tone="warning">Not set – MD to give</Badge> : <span className="font-semibold text-ink">gross margin at least {data.threshold}%</span>}
            </span>
          }
        >
          <FlowTable props={table} chain={{ label: "key" }} />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
