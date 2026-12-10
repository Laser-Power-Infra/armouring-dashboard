import Link from "next/link";
import { connection } from "next/server";
import type { FlowAccountabilityData } from "@/components/flow/data-shapes";
import { FlowPage } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { MD_TO_GIVE } from "@/components/flow/words";
import { Empty } from "@/components/ui/feedback";
import { Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { Panel, Stat } from "@/components/ui/panel";
import { flowAccountability } from "@/lib/flow/data";
import { int } from "@/lib/format";
import { requireFlowUser } from "../_auth";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Who holds what (Business Flow)" };
export const instant = false;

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
  const view = { person, function: fn };
  const [people, functions, unheld, betweenFunctions, betweenPositions, items] = await Promise.all([
    flowProps("flow-holders-person", view),
    flowProps("flow-holders-function", view),
    flowProps("flow-unheld", view),
    flowProps("flow-handoffs-function", view),
    flowProps("flow-handoffs-position", view),
    flowProps("flow-held-items", view),
  ]);
  const chain = { key: "key" };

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
          {data.people.length ? <FlowTable props={people} query={{ column: "name", path: "/flow/accountability", param: "person" }} /> : <Empty>Nothing held yet.</Empty>}
        </Panel>
        <Panel id="functions" title="By function" glyph="layers">
          {data.functions.length ? <FlowTable props={functions} query={{ column: "name", path: "/flow/accountability", param: "function" }} /> : <Empty>Nothing held yet.</Empty>}
        </Panel>
      </div>

      <Panel id="unheld" title={`No one holds this (${int(data.unheld.length)})`} subtitle="Open items without a holder: each needs a name." glyph="list">
        {data.unheld.length ? (
          <FlowTable props={unheld} chain={chain} />
        ) : (
          <Empty>Every open item has a holder.</Empty>
        )}
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel id="between-functions" title="Waiting between functions" subtitle="e.g. Sales → Planning. Longest wait first." glyph="clock">
          <FlowTable props={betweenFunctions} chain={chain} />
        </Panel>
        <Panel id="between-positions" title="Waiting between positions" subtitle="e.g. executive → APP / APS / APM approver → HOD → MD. Longest wait first." glyph="clock">
          <FlowTable props={betweenPositions} chain={chain} />
        </Panel>
      </div>

      <Panel id="items" title="All open items and their holders" glyph="list">
        <FlowTable props={items} chain={chain} />
      </Panel>
    </FlowPage>
  );
}
