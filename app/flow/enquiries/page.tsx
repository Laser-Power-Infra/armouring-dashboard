import Link from "next/link";
import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Empty } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/panel";
import { flowEnquiries } from "@/lib/flow/data";
import type { EnquiryRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { UNALLOCATED } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Enquiries (Business Flow)" };
export const instant = false;

const TYPES = ["Tender", "Laser Tender", "Purchase", "Budgetary"] as const;

/** Stage 1 – Enquiry: the terminal's enquiries with its fields, its left-panel totals, and the mails waiting for a person. */
export default async function FlowEnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/enquiries");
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
    return q.size ? `/flow/enquiries?${q}` : "/flow/enquiries";
  };

  const view = { period };
  const [table, waitingTable] = await Promise.all([flowProps("flow-enquiries", view, initialFilters), flowProps("flow-enquiries-waiting", view)]);
  const lan = { app: "terminal", numberKey: "docketNo" } as const;

  const totals: { label: string; n: number; href: string; tone?: "warning" }[] = [
    { label: "Total", n: enquiries.length, href: link() },
    ...TYPES.map((t) => ({ label: t === "Tender" ? "Tenders" : t === "Purchase" ? "Purchases" : t, n: ofType(t), href: link("type", t) })),
    { label: UNALLOCATED, n: unallocated, href: link("allocatedTo", UNALLOCATED), tone: unallocated ? ("warning" as const) : undefined },
    { label: "With quotation", n: withQuotation, href: link() },
  ];

  return (
    <FlowPage title="Stage 1 · Enquiries" subtitle="Enquiries from the terminal (new enquiry form and enquiry mails), with the terminal's fields. Open a docket for its chain: quotation, contract.">
      <SyncStrip sources={["enquiries"]} statuses={data.lastSynced} />
      <div className="flex flex-wrap items-center gap-4">
        <LinkSwitch label="Period" options={periodOptions("/flow/enquiries", sp)} current={period} />
        <span className="ml-auto">
          <LanLink app="terminal" />
        </span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Enquiry totals" className="space-y-4 rounded-panel border border-line-2 bg-surface p-4 lg:sticky lg:top-32">
          <ul className="space-y-0.5">
            {totals.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex h-8 items-center justify-between rounded-control px-2 text-label hover:bg-ground">
                  <span className={t.tone === "warning" ? "font-medium text-warning" : "text-ink"}>{t.label}</span>
                  <span className="num font-semibold">{int(t.n)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div>
            <h2 className="px-2 text-caption text-ink-2">Allocated to</h2>
            <ul className="mt-1 space-y-0.5">
              {people.map(([name, n]) => (
                <li key={name}>
                  <Link
                    href={link("allocatedTo", name)}
                    aria-current={initialFilters.allocatedTo === name ? "true" : undefined}
                    className="flex h-8 items-center justify-between rounded-control px-2 text-label hover:bg-ground aria-[current]:bg-primary-tint aria-[current]:text-primary"
                  >
                    <span className="truncate">{name}</span>
                    <span className="num font-semibold">{int(n)}</span>
                  </Link>
                </li>
              ))}
              {people.length === 0 && <li className="px-2 text-label text-ink-2">No one allocated yet.</li>}
            </ul>
          </div>
        </aside>

        <Panel id="enquiries" title="Enquiries" subtitle="Doubtful enquiry mails are not counted here; they wait for a person below." glyph="list">
          <FlowTable props={table} chain={{ docketNo: "docketNo", quotationNo: "quotationNo", contractNo: "contractNo" }} lan={lan} />
        </Panel>
      </div>

      <Panel
        id="waiting"
        title={`Waiting for a person (${int(waiting.length)})`}
        subtitle="Enquiry mails the terminal was not sure about: they look like an old enquiry, or not a cable or conductor enquiry. A person decides in the terminal's Enquiry mails page."
        glyph="people"
      >
        {waiting.length ? (
          <FlowTable props={waitingTable} lan={lan} />
        ) : (
          <Empty>No enquiry mails are waiting for a person.</Empty>
        )}
      </Panel>
    </FlowPage>
  );
}
