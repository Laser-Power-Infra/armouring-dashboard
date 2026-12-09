import { connection } from "next/server";
import type { ClockRow, FlowClocksData } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { SourceNote, SyncStrip } from "@/components/flow/sync-strip";
import { CLOCK_TONES, MD_TO_GIVE } from "@/components/flow/words";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowClocks } from "@/lib/flow/data";
import { days, int } from "@/lib/format";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Response time (Business Flow)" };
export const instant = false;

const STAGE_NAME = ["Tender", "Enquiry", "Quotation", "Sales contract"];
/** Who has the ball (baseline "15 gaps"): Us = "Hum", Customer = "Customer / Bahar". */
const BALL = [
  { value: "all", label: "All" },
  { value: "Us", label: "With us" },
  { value: "Customer", label: "With the customer" },
] as const;

/** Nearest-rank percentile of sorted numbers. */
const pct = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : null);
const stats = (rows: ClockRow[]) => {
  const d = rows.map((r) => r.days).sort((a, b) => a - b);
  return { n: d.length, median: pct(d, 50), p90: pct(d, 90) };
};
const fmt = (v: number | null) => (v === null ? "–" : days(v));

const columns: SortColumn[] = [
  { key: "key", label: "Item", kind: "text", href: "/flow/chain" },
  { key: "gap", label: "Gap", kind: "text", filter: true },
  { key: "stage", label: "Stage", kind: "text", filter: true },
  { key: "party", label: "Party", kind: "text", filter: true },
  { key: "from", label: "Clock started", kind: "date" },
  { key: "to", label: "Clock stopped", kind: "date" },
  { key: "state", label: "Open / closed", kind: "text", filter: true },
  { key: "days", label: "Days open / taken", kind: "number", format: "num" },
  { key: "ball", label: "Ball with", kind: "text", filter: true },
  { key: "owner", label: "Held by", kind: "text", filter: true },
  { key: "limitDays", label: "Limit (days)", kind: "text" },
  { key: "status", label: "Status", kind: "text", filter: true, tones: CLOCK_TONES },
];

/** Goal (user, 10-Dec-26): prompt customer response, live information, limits stage-wise. Gap Tracker for Phase A. */
export default async function FlowResponsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/response");
  const sp = await searchParams;
  const ball = BALL.find((b) => b.value === one(sp, "ball"))?.value ?? "all";
  const data: FlowClocksData = await flowClocks({});
  const shown = ball === "all" ? data.rows : data.rows.filter((r) => r.ball === ball);

  const month = new Date().toISOString().slice(0, 7);
  const eqDone = data.rows.filter((r) => r.gapId === "enqToQuote" && !r.open && r.to?.startsWith(month));
  const all = stats(eqDone);
  const people = [...new Set(eqDone.map((r) => r.owner ?? "No one"))]
    .map((p) => ({ p, ...stats(eqDone.filter((r) => (r.owner ?? "No one") === p)) }))
    .sort((a, b) => (b.median ?? 0) - (a.median ?? 0));
  const openLate = data.rows.filter((r) => r.open && r.status === "Late");
  const openWithUs = data.rows.filter((r) => r.open && r.ball === "Us");

  const rows = shown.map((r) => ({
    id: `${r.key}|${r.gap}`,
    key: r.key,
    gap: r.gap,
    stage: `${r.stage} ${STAGE_NAME[r.stage] ?? ""}`.trim(),
    party: r.party,
    from: r.from,
    to: r.to,
    state: r.open ? "Open" : "Closed",
    days: Math.round(r.days * 10) / 10,
    ball: r.ball === "Us" ? "Us" : "Customer",
    owner: r.owner,
    limitDays: r.limitDays === null ? MD_TO_GIVE : String(r.limitDays),
    status: r.status,
  }));

  return (
    <FlowPage title="Response time" subtitle="Each gap between two stages has a clock: it starts when one stage ends and stops when the next stage's document arrives. Ball with: who has to act now.">
      <SyncStrip sources={["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts"]} statuses={data.lastSynced} labels={{ erpContracts: "SFG (live ERP) – contract lines" }} />

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Enquiry → quotation, median (this month)" value={fmt(all.median)} unit="days" note={<SourceNote source="erpQuotations" statuses={data.lastSynced} />} />
        <Stat label="Enquiry → quotation, 90% within" value={fmt(all.p90)} unit="days" note={`${int(all.n)} quotations sent this month`} />
        <Stat label="Open and late" value={int(openLate.length)} tone={openLate.length ? "critical" : undefined} note={<SourceNote source="enquiries" statuses={data.lastSynced} />} />
        <Stat label="Open, ball with us" value={int(openWithUs.length)} note="We have to act" />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel id="by-person" title="Enquiry → quotation by person, this month" subtitle="Slowest first. Median and the time 90% of quotations went out within." glyph="people">
          <SmallTable
            head={["Person", "Quotations", "Median days", "90% within (days)"]}
            rows={people.map((p) => [p.p, int(p.n), fmt(p.median), fmt(p.p90)])}
            empty="No quotation sent this month yet."
          />
        </Panel>
        <Panel id="limits" title="Stage limits" subtitle="Standard days, owner, backup and HOD per stage. Read-only for now; blanks are for the MD to give." glyph="clock">
          <SmallTable
            head={["Stage", "Standard days", "Owner", "Backup", "HOD"]}
            rows={data.limits.map((l) => [`${l.stage} ${l.label}`, l.standardDays === null ? MD_TO_GIVE : String(l.standardDays), l.owner ?? MD_TO_GIVE, l.backup ?? MD_TO_GIVE, l.hod ?? MD_TO_GIVE])}
            empty={`No stage limits yet: ${MD_TO_GIVE}.`}
            flag={MD_TO_GIVE}
          />
        </Panel>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <LinkSwitch label="Ball with" current={ball} options={BALL.map((b) => ({ value: b.value, label: b.label, href: b.value === "all" ? "/flow/response" : `/flow/response?ball=${b.value}` }))} />
      </div>
      <Panel id="gaps" title="Gaps" subtitle="Tender due → bid submitted, enquiry → quotation (our response time to the customer), quotation → contract (the customer's)." glyph="list">
        <FlowTable label="gaps" columns={columns} rows={rows} rowKey="id" defaultSort={{ key: "days", dir: "desc" }} empty="No gaps to show." />
      </Panel>
    </FlowPage>
  );
}

const cell = "border-b border-line-2 px-3 py-2";

function SmallTable({ head, rows, empty, flag }: { head: string[]; rows: string[][]; empty: string; flag?: string }) {
  if (!rows.length) return <p className="text-label text-ink-2">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-label">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`${cell} bg-ground text-caption font-normal text-ink-2 ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((v, i) => (
                <td key={i} className={`${cell} ${i ? "num text-right" : ""} ${flag && v === flag ? "text-warning" : ""}`}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
