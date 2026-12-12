import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { Empty } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/panel";
import { NotConnected } from "@/components/ui/not-connected";
import { flowNotConnected } from "@/lib/not-connected";
import { flowEnquiries } from "@/lib/flow/data";
import type { EnquiryRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import type { SideItem } from "@/lib/nav";
import { UNALLOCATED } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Enquiries (Business Flow)" };
export const instant = false;

const TYPES = ["Tender", "Laser Tender", "Purchase", "Budgetary"] as const;
const PATH = "/flow/enquiries";

/** Stage 1 – Enquiry: the terminal's enquiries with its fields, its totals (sidebar views), and the mails waiting for a person. */
export default async function FlowEnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser(PATH);
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const data: FlowList<EnquiryRow> = await flowEnquiries();
  const inRange = data.rows.filter((e) => inPeriod(e.enquiryDate, start));
  // Doubtful enquiry mails are not enquiries yet: they wait for a person and stay out of the totals.
  const enquiries = inRange.filter((e) => !e.needsHuman);
  const waiting = inRange.filter((e) => e.needsHuman);

  const byPerson = new Map<string, number>();
  for (const e of enquiries) if (e.allocatedTo) byPerson.set(e.allocatedTo, (byPerson.get(e.allocatedTo) ?? 0) + 1);
  const people = [...byPerson].sort((a, b) => b[1] - a[1]);
  const ofType = (t: string) => enquiries.filter((e) => e.type === t).length;
  const unallocated = enquiries.filter((e) => !e.allocatedTo).length;
  const withQuotation = enquiries.filter((e) => e.quotationNo).length;

  const filterKeys = ["type", "allocatedTo"] as const;
  const initialFilters = Object.fromEntries(filterKeys.flatMap((k) => (one(sp, k) ? [[k, one(sp, k)!]] : [])));
  const link = (k?: (typeof filterKeys)[number], v?: string) => {
    const q = new URLSearchParams();
    if (period !== "12m") q.set("period", period);
    if (k && v) q.set(k, v);
    return q.size ? `${PATH}?${q}` : PATH;
  };

  // The totals are the page's views, in the sidebar under Enquiries (user, 10-Dec-26).
  const view = (label: string, n: number, k?: (typeof filterKeys)[number], v?: string, badge?: boolean): SideItem => ({
    label,
    path: PATH,
    abs: true,
    href: link(k, v),
    current: k ? initialFilters[k] === v : !initialFilters.type && !initialFilters.allocatedTo,
    ...(badge && n ? { badge: n } : { count: n }),
  });
  const views: SideItem[] = [
    view("All enquiries", enquiries.length),
    ...TYPES.map((t) => view(t === "Tender" ? "Tenders" : t === "Purchase" ? "Purchases" : t, ofType(t), "type", t)),
    view(UNALLOCATED, unallocated, "allocatedTo", UNALLOCATED, true),
    ...people.map(([name, n]) => view(name, n, "allocatedTo", name)),
  ];
  const shown = views.find((v) => v.current)?.label ?? "All enquiries";

  const [table, waitingTable] = await Promise.all([flowProps("flow-enquiries", { period }, initialFilters), flowProps("flow-enquiries-waiting", { period })]);
  const lan = { app: "terminal", numberKey: "docketNo" } as const;
  const sync = syncHeader(["enquiries"], data.lastSynced);
  const missing = flowNotConnected("enquiries", data.lastSynced);

  return (
    <FlowFrame side={{ [PATH]: { children: views } }}>
      <FlowPage
        title="Stage 1 · Enquiries"
        subtitle={<>Enquiries from the terminal (new enquiry form and enquiry mails), with the terminal&apos;s fields. Open a docket for its chain: quotation, contract.{sync.sources}</>}
        updated={sync.updated}
        actions={
          <>
            <LinkSwitch label="Period" options={periodOptions(PATH, sp)} current={period} />
            <LanLink app="terminal" />
            <FlowViewSwitch />
          </>
        }
      >
        {missing ? (
          <NotConnected message={missing}>
            Enquiries come from the terminal / office-app database and the enquiry mailbox (enquiry@laserpowerinfra.com). Read access is with IT (request of 10-Dec-26); until then no enquiry is counted.
          </NotConnected>
        ) : (
        <>
        <Panel
          id="enquiries"
          title={initialFilters.allocatedTo && initialFilters.allocatedTo !== UNALLOCATED ? `Allocated to ${shown}` : shown}
          subtitle="Doubtful enquiry mails are not counted here; they wait for a person below."
          aside={<span className="num text-label text-ink-2">{int(withQuotation)} of {int(enquiries.length)} with a quotation</span>}
        >
          <FlowTable props={{ ...table, rowLink: { path: "/enquiry/docket", key: "docketNo" } }} chain={{ docketNo: "docketNo", quotationNo: "quotationNo", contractNo: "contractNo" }} lan={lan} />
        </Panel>

        <Panel
          id="waiting"
          title={`Waiting for a person (${int(waiting.length)})`}
          subtitle="Enquiry mails the terminal was not sure about: they look like an old enquiry, or not a cable or conductor enquiry. A person decides in the terminal's Enquiry mails page."
        >
          {waiting.length ? <FlowTable props={waitingTable} lan={lan} /> : <Empty>No enquiry mails are waiting for a person.</Empty>}
        </Panel>
        </>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
