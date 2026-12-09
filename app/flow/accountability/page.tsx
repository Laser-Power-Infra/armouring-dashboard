import Link from "next/link";
import { connection } from "next/server";
import type { FlowAccountabilityData, HeldItem, HolderSummary } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { FlowPage } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { ESCALATION_TONES, MD_TO_GIVE } from "@/components/flow/words";
import { Empty } from "@/components/ui/feedback";
import { Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowAccountability } from "@/lib/flow/data";
import { int } from "@/lib/format";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Who holds what (Business Flow)" };
export const instant = false;

const STAGE_NAME = ["Tender", "Enquiry", "Quotation", "Sales contract"];
const NO_ONE = "No one";

const itemColumns: SortColumn[] = [
  { key: "key", label: "Item", kind: "text", href: "/flow/chain" },
  { key: "what", label: "What", kind: "text" },
  { key: "stage", label: "Stage", kind: "text", filter: true },
  { key: "party", label: "Party", kind: "text", filter: true },
  { key: "holder", label: "Held by", kind: "text", filter: true, tones: { [NO_ONE]: "critical" } },
  { key: "function", label: "Function", kind: "text", filter: true },
  { key: "sinceDays", label: "Days held", kind: "number", format: "num" },
  { key: "late", label: "Late?", kind: "text", filter: true, tones: { Late: "critical", "On time": "good" } },
  { key: "escalation", label: "Escalation reached", kind: "text", filter: true, tones: ESCALATION_TONES },
];
const handoffColumns: SortColumn[] = [
  { key: "key", label: "Item", kind: "text", href: "/flow/chain" },
  { key: "from", label: "From", kind: "text", filter: true },
  { key: "to", label: "To", kind: "text", filter: true },
  { key: "days", label: "Days waiting", kind: "number", format: "num" },
  { key: "holder", label: "Held by", kind: "text", filter: true, tones: { [NO_ONE]: "critical" } },
  { key: "limitDays", label: "Limit (days)", kind: "text" },
  { key: "status", label: "Escalation reached", kind: "text", filter: true, tones: ESCALATION_TONES },
];

const itemRow = (i: HeldItem) => ({
  id: `${i.key}|${i.stage}`,
  key: i.key,
  what: i.what,
  stage: `${i.stage} ${STAGE_NAME[i.stage] ?? ""}`.trim(),
  party: i.party,
  holder: i.holder ?? NO_ONE,
  function: i.function,
  sinceDays: Math.round(i.sinceDays),
  late: i.late ? "Late" : "On time",
  escalation: i.escalation,
});

/** Goal (user, 10-Dec-26): responsibility at every stage; no gaps between functions or positions. */
export default async function FlowAccountabilityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/accountability");
  const sp = await searchParams;
  const person = one(sp, "person") || undefined;
  const fn = one(sp, "function") || undefined;
  const [all, filtered]: [FlowAccountabilityData, FlowAccountabilityData | null] = await Promise.all([
    flowAccountability({}),
    person || fn ? flowAccountability({ person, function: fn }) : Promise.resolve(null),
  ]);
  const data = filtered ?? all;

  const ownersMissing = data.limits.length === 0 || data.limits.some((l) => !l.owner || !l.backup || !l.hod);
  const handoffs = data.handoffs.map((h) => ({
    id: `${h.key}|${h.kind}|${h.from}|${h.to}`,
    key: h.key,
    from: h.from,
    to: h.to,
    days: Math.round(h.days),
    holder: h.holder ?? NO_ONE,
    limitDays: h.limitDays === null ? MD_TO_GIVE : String(h.limitDays),
    status: h.status,
  }));
  const byKind = (k: "function" | "position") => handoffs.filter((_, i) => data.handoffs[i].kind === k);

  return (
    <FlowPage title="Who holds what" subtitle="Every open item has one holder. Per person and per function: what they hold, what is late, and how far it has escalated. Then what no one holds, and work waiting between functions and positions.">
      <SyncStrip sources={["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts"]} statuses={data.lastSynced} labels={{ erpContracts: "SFG (live ERP) – contract lines" }} />

      <form action="/flow/accountability" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-caption text-ink-2">
          Person
          <Select name="person" defaultValue={person ?? ""} className="min-w-48">
            <option value="">Everyone</option>
            {all.people.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-ink-2">
          Function
          <Select name="function" defaultValue={fn ?? ""} className="min-w-48">
            <option value="">All functions</option>
            {all.functions.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))}
          </Select>
        </label>
        <button type="submit" className={buttonClass("secondary")}>
          Show
        </button>
        {(person || fn) && (
          <Link href="/flow/accountability" className={buttonClass("quiet")}>
            Clear
          </Link>
        )}
      </form>

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Open items held" value={int(data.items.length)} />
        <Stat label="Late" value={int(data.items.filter((i) => i.late).length)} tone={data.items.some((i) => i.late) ? "critical" : undefined} />
        <Stat label="No one holds" value={int(data.unheld.length)} tone={data.unheld.length ? "critical" : undefined} />
        <Stat label="Handoffs waiting" value={int(data.handoffs.length)} />
      </div>

      {ownersMissing && (
        <p className="flex flex-wrap items-center gap-2 rounded-control bg-warning-bg px-3 py-2 text-label text-warning">
          <span aria-hidden className="font-bold">!</span>
          Owner / backup / HOD: {MD_TO_GIVE}. Until the stage owners are set, escalation stops at the holder.
          <Link href="/flow/response#limits" className="font-medium underline">
            See stage limits
          </Link>
        </p>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel id="people" title="By person" glyph="people">
          <HolderTable rows={data.people} param="person" />
        </Panel>
        <Panel id="functions" title="By function" glyph="layers">
          <HolderTable rows={data.functions} param="function" />
        </Panel>
      </div>

      <Panel id="unheld" title={`No one holds this (${int(data.unheld.length)})`} subtitle="Open items without a holder: each needs a name." glyph="list">
        {data.unheld.length ? (
          <FlowTable label="items no one holds" columns={itemColumns} rows={data.unheld.map(itemRow)} rowKey="id" defaultSort={{ key: "sinceDays", dir: "desc" }} />
        ) : (
          <Empty>Every open item has a holder.</Empty>
        )}
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel id="between-functions" title="Waiting between functions" subtitle="e.g. Sales → Planning. Longest wait first." glyph="clock">
          <FlowTable label="handoffs between functions" columns={handoffColumns} rows={byKind("function")} rowKey="id" defaultSort={{ key: "days", dir: "desc" }} empty="Nothing waiting between functions." />
        </Panel>
        <Panel id="between-positions" title="Waiting between positions" subtitle="e.g. executive → APP / APS / APM approver → HOD → MD. Longest wait first." glyph="clock">
          <FlowTable label="handoffs between positions" columns={handoffColumns} rows={byKind("position")} rowKey="id" defaultSort={{ key: "days", dir: "desc" }} empty="Nothing waiting between positions." />
        </Panel>
      </div>

      <Panel id="items" title="All open items and their holders" glyph="list">
        <FlowTable label="open items" columns={itemColumns} rows={data.items.map(itemRow)} rowKey="id" defaultSort={{ key: "sinceDays", dir: "desc" }} empty="No open items." />
      </Panel>
    </FlowPage>
  );
}

const cell = "border-b border-line-2 px-3 py-2";

function HolderTable({ rows, param }: { rows: HolderSummary[]; param: "person" | "function" }) {
  if (!rows.length) return <Empty>Nothing held yet.</Empty>;
  const sorted = [...rows].sort((a, b) => b.late - a.late || b.held - a.held);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-label">
        <thead>
          <tr>
            {[param === "person" ? "Person" : "Function", "Held", "Late", "Oldest (days)", "Escalation reached"].map((h, i) => (
              <th key={h} className={`${cell} bg-ground text-caption font-normal text-ink-2 ${i && i < 4 ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.name}>
              <td className={cell}>
                <Link href={`/flow/accountability?${param}=${encodeURIComponent(r.name)}`} className="font-medium text-primary hover:underline">
                  {r.name}
                </Link>
                {param === "person" && r.function && <span className="ml-1.5 text-caption text-ink-2">{r.function}</span>}
              </td>
              <td className={`${cell} num text-right`}>{int(r.held)}</td>
              <td className={`${cell} num text-right ${r.late ? "font-semibold text-critical" : ""}`}>{r.late ? `${int(r.late)} late` : "0"}</td>
              <td className={`${cell} num text-right`}>{r.oldestDays === null ? "–" : int(Math.round(r.oldestDays))}</td>
              <td className={cell}>
                <Badge tone={ESCALATION_TONES[r.escalation as keyof typeof ESCALATION_TONES] ?? "neutral"}>{r.escalation}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
