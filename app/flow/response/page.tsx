import { connection } from "next/server";
import type { FlowClocksData } from "@/components/flow/data-shapes";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import { flowNotConnected } from "@/lib/not-connected";
import { RULES_STATUS } from "@/lib/flow/rules";
import { flowClocks } from "@/lib/flow/data";
import { days, int } from "@/lib/format";
import { BALL, ballOf, responseStats } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Response time (Business Flow)" };
export const instant = false;

const fmt = (v: number | null) => (v === null ? "–" : days(v));

/** Goal (user, 10-Dec-26): prompt customer response, live information, limits stage-wise. Gap Tracker for Phase A. */
export default async function FlowResponsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/response");
  const sp = await searchParams;
  const ball = ballOf(one(sp, "ball"));
  const data: FlowClocksData = await flowClocks({});
  const { all } = responseStats(data.rows);
  const openLate = data.rows.filter((r) => r.open && r.status === "Late");
  const openWithUs = data.rows.filter((r) => r.open && r.ball === "Us");

  const [gaps, people, limits] = await Promise.all([flowProps("flow-gaps", { ball }), flowProps("flow-response-people"), flowProps("flow-stage-limits")]);
  const steps = await flowProps("flow-rule-steps");

  const sync = syncHeader(["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts"], data.lastSynced, { erpContracts: "SFG (live ERP) – contract lines" });

  const enquiriesMissing = flowNotConnected("enquiries", data.lastSynced);

  return (
    <FlowFrame>
      <FlowPage
        title="Response time"
        subtitle={<>Each gap between two stages has a clock: it starts when one stage ends and stops when the next stage&apos;s document arrives. Ball with: who has to act now.{sync.sources}</>}
        updated={sync.updated}
        actions={<FlowViewSwitch />}
      >

        {enquiriesMissing && <p className="text-label font-medium text-warning">Enquiry → quotation clocks need the enquiries: {enquiriesMissing}. The figures below cover the connected stages only.</p>}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
          <Stat label="Enquiry → quotation, median (this month)" value={fmt(all.median)} unit="days" />
          <Stat label="Enquiry → quotation, 90% within" value={fmt(all.p90)} unit="days" note={`${int(all.n)} quotations sent this month`} />
          <Stat label="Open and late" value={int(openLate.length)} tone={openLate.length ? "critical" : undefined} />
          <Stat label="Open, ball with us" value={int(openWithUs.length)} note="We have to act" />
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel id="by-person" title="Enquiry → quotation by person, this month" subtitle="Slowest first. Median and the time 90% of quotations went out within.">
            <FlowTable props={people} />
          </Panel>
          <Panel id="limits" title="Stage limits" subtitle="Standard days, owner, backup and HOD per stage. Read-only for now; blanks are for the MD to give.">
            <FlowTable props={limits} />
          </Panel>
        </div>
        <Panel id="steps" title="Enquiry → quotation steps" subtitle={`Owner and limit per step; the enquiry → quotation limit is their sum in working days (Mon–Sat, HR holidays stop the timer). ${RULES_STATUS}.`}>
          <FlowTable props={steps} />
        </Panel>

        <Panel
          id="gaps"
          title="Gaps"
          subtitle="Tender due → bid submitted, enquiry → quotation (our response time to the customer), quotation → contract (the customer's)."
          aside={<LinkSwitch label="Ball with" current={ball} options={BALL.map((b) => ({ value: b.value, label: b.label, href: b.value === "all" ? "/flow/response#gaps" : `/flow/response?ball=${b.value}#gaps` }))} />}
        >
          <FlowTable props={gaps} chain={{ key: "key" }} />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
