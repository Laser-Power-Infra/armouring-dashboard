import Link from "next/link";
import { connection } from "next/server";
import type { FlowHomeData, FlowList, FlowProfitData } from "@/components/flow/data-shapes";
import { fyOf, inFy } from "@/components/flow/fy";
import { FlowPage, RedCount } from "@/components/flow/page";
import { syncHeader } from "@/components/flow/sync-strip";
import { InfoTip } from "@/components/ui/info-tip";
import { PROFIT_ORDER, PROFIT_TONES } from "@/components/flow/words";
import { Badge } from "@/components/ui/panel";
import { flowHome, flowProfit, flowTenders } from "@/lib/flow/data";
import type { TenderRow } from "@/lib/flow/types";
import { int, km } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { flowNotConnected } from "@/lib/not-connected";
import type { FlowSource } from "@/lib/flow/types";
import { requireFlowUser } from "./_auth";
import { FlowFrame, FlowViewSwitch } from "./_frame";

export const metadata = { title: "Business Flow" };
export const instant = false;

const STAGE_PAGE = ["/flow/tenders", "/flow/enquiries", "/flow/quotations", "/flow/contracts"] as const;
/** The source each stage's count comes from: a stage whose source is not connected says so instead of 0. */
const STAGE_SOURCE: readonly FlowSource[] = ["erpTenders", "enquiries", "erpQuotations", "erpContracts"];

/** Flow Home, Phase A: the line of stages 0–3, then the year's profit, win/loss, and what is stuck. */
export default async function FlowHomePage() {
  await connection();
  await requireFlowUser("/flow");
  const fy = fyOf();
  const [home, profit, tenders]: [FlowHomeData, FlowProfitData, FlowList<TenderRow>] = await Promise.all([flowHome(), flowProfit({ fy, by: "contract" }), flowTenders()]);
  const statuses = [...home.lastSynced, ...profit.lastSynced, ...tenders.lastSynced];

  const fyTenders = tenders.rows.filter((t) => inFy(t.vrDate ?? t.deadline, fy));
  const won = fyTenders.filter((t) => t.won === true).length;
  const lost = fyTenders.filter((t) => t.won === false).length;
  const decided = won + lost;
  const byStatus = PROFIT_ORDER.map((s) => ({ s, rows: profit.rows.filter((r) => r.status === s) }));
  const sync = syncHeader(["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts", "mailTrail"], statuses, { erpContracts: "SFG (live ERP) – contract lines" });

  return (
    <FlowFrame>
      <FlowPage
        title="Business Flow"
        subtitle={<>Enquiry to contract (stages 0–3), company level. Each figure opens the list behind it.{sync.sources}</>}
        updated={sync.updated}
        actions={<FlowViewSwitch />}
      >
        {/* The stage line */}
        <section aria-label="Stages 0 to 3">
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {home.stages.map((s, i) => {
              const missing = STAGE_SOURCE[s.stage] ? flowNotConnected(STAGE_SOURCE[s.stage], statuses) : null;
              return (
              <li key={s.stage} className="relative">
                <Link href={STAGE_PAGE[s.stage] ?? "/flow"} className="flex h-full flex-col gap-2 rounded-panel border border-line-2 bg-surface p-4 hover:border-(--brand-blue)">
                  <div className="flex items-center gap-2">
                    <span className="num inline-flex size-7 items-center justify-center rounded-full bg-(--brand-blue) text-caption font-semibold text-white">{s.stage}</span>
                    <span className="text-title">{s.label}</span>
                  </div>
                  {missing ? (
                    <p className="text-label font-medium text-warning">{missing}</p>
                  ) : (
                  <>
                  <div className="num text-figure">{int(s.count)}</div>
                  <div className="num flex flex-wrap gap-x-3 text-label text-ink-2">
                    {s.km !== null && <span>{km(s.km, 1)} km</span>}
                    {s.rupees !== null && <span>{rupees(s.rupees)}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <RedCount n={s.red} />
                    <RedCount n={s.late} word="late" />
                    <Badge tone="neutral">{int(s.ballWithUs)} with us</Badge>
                  </div>
                  {s.redWhy && <p className="text-caption text-ink-2">Red: {s.redWhy}</p>}
                  </>
                  )}
                </Link>
                {i < home.stages.length - 1 && (
                  <span aria-hidden className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-ink-3 xl:block">
                    →
                  </span>
                )}
              </li>
              );
            })}
          </ol>
          {home.stages.length === 0 && <p className="text-label text-ink-2">No stage figures yet: the first sync fills them.</p>}
        </section>

        {/* Goal 1: did the year's business yield enough profit? */}
        <section aria-labelledby="profit-title">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="profit-title" className="text-title">
              Profit by order, FY {fy}
            </h2>
            <InfoTip label="Profit by order">Contracts billed in the year. Conversion cost (machine, labour, power) is not connected yet.</InfoTip>
            <span className="text-label text-ink-2">
              {profit.threshold === null ? "Threshold not set – MD to give" : profit.thresholdLabel ? `Enough profit = margin at least ${profit.threshold}% · ${profit.thresholdLabel}` : `Enough profit = margin at least ${profit.threshold}%`}
            </span>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {byStatus.map(({ s, rows }) => (
              <li key={s}>
                <Link href={`/flow/profit?status=${encodeURIComponent(s)}`} className="flex h-full flex-col gap-1 rounded-control border border-line-2 p-3 hover:bg-ground">
                  <Badge tone={PROFIT_TONES[s as keyof typeof PROFIT_TONES]}>{s}</Badge>
                  <span className="num text-figure">{int(rows.length)}</span>
                  <span className="num text-caption text-ink-2">{rupees(rows.reduce((a, r) => a + r.revenue, 0))} revenue</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Tile href="/flow/tenders" title={`Tenders won / lost, FY ${fy}`}>
            <span className="num text-figure">
              {int(won)} / {int(lost)}
            </span>
            <span className="text-label text-ink-2">{decided ? `Win rate ${Math.round((won / decided) * 100)}% of decided tenders` : "No results known yet"}</span>
          </Tile>
          <Tile href="/flow/response" title="Response time">
            <span className="num text-figure">{int(home.stages.reduce((a, s) => a + s.late, 0))}</span>
            <span className="text-label text-ink-2">late across stages 0–3</span>
            {flowNotConnected("enquiries", statuses) && <span className="text-caption text-warning">Enquiry stage not counted: {flowNotConnected("enquiries", statuses)}</span>}
          </Tile>
          <Tile title="Unlinked items">
            <span className="num text-figure">{int(home.unlinked)}</span>
            <span className="text-label text-ink-2">{home.unlinked ? "A document is missing the number of the stage before it" : "Every item carries the number before it"}</span>
          </Tile>
          <Tile title="Leaks">
            <span className="num text-figure">{int(home.leaks)}</span>
            <span className="text-label text-ink-2">{home.leaks ? "Quantities that do not match between two stages" : "Quantities match between stages"}</span>
            {home.leaks > 0 && <RedCount n={home.leaks} word="leak" />}
          </Tile>
        </div>
      </FlowPage>
    </FlowFrame>
  );
}

/** A figure. With `href` it opens its list; without, the list is a later screen (Leak list: build step 3). */
function Tile({ href, title, children }: { href?: string; title: string; children: React.ReactNode }) {
  const inner = (
    <>
      <span className="text-label font-semibold">{title}</span>
      {children}
    </>
  );
  const box = "flex flex-col gap-1 rounded-panel border border-line-2 bg-surface p-4";
  return href ? (
    <Link href={href} className={`${box} hover:border-(--brand-blue)`}>
      {inner}
    </Link>
  ) : (
    <div className={box}>{inner}</div>
  );
}
