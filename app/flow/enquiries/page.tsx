import Link from "next/link";
import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { FlowTable } from "@/components/flow/flow-table";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Empty } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { flowEnquiries } from "@/lib/flow/data";
import type { EnquiryRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { requireFlowUser } from "../_auth";

export const metadata = { title: "Enquiries (Business Flow)" };
export const instant = false;

const UNALLOCATED = "Unallocated";
const TYPES = ["Tender", "Laser Tender", "Purchase", "Budgetary"] as const;

const columns: SortColumn[] = [
  { key: "docketNo", label: "Docket", kind: "text", href: "/flow/chain" },
  { key: "heldBy", label: "Held by", kind: "text", filter: true },
  { key: "enquiryDate", label: "Date", kind: "date" },
  { key: "party", label: "Party", kind: "text", filter: true },
  { key: "utility", label: "Utility", kind: "text", filter: true },
  { key: "type", label: "Type", kind: "text", filter: true },
  { key: "item", label: "Item", kind: "text" },
  { key: "tenderQty", label: "Qty", kind: "number", format: "num" },
  { key: "priceBasis", label: "Price basis", kind: "text", filter: true },
  { key: "alRate", label: "AL rate (₹/kg)", kind: "number", format: "num" },
  { key: "cuRate", label: "CU rate (₹/kg)", kind: "number", format: "num" },
  { key: "quotationNo", label: "Quotation no.", kind: "text", href: "/flow/chain" },
  { key: "quotationDate", label: "Quotation date", kind: "date" },
  { key: "contractNo", label: "Contract no.", kind: "text", href: "/flow/chain" },
  { key: "lostOrScope", label: "Lost / Still Scope", kind: "text", filter: true, tones: { Lost: "warning", "Still Scope": "neutral" } },
  { key: "accountHolder", label: "Account holder", kind: "text", filter: true },
  { key: "allocatedTo", label: "Allocated to", kind: "text", filter: true, tones: { [UNALLOCATED]: "warning" } },
  { key: "status", label: "Status", kind: "text", filter: true },
  { key: "reverseAuction", label: "Reverse auction", kind: "text", filter: true },
  { key: "cvaValue", label: "CVA value", kind: "number", format: "num" },
  { key: "tenderRefNo", label: "Tender ref. no.", kind: "text" },
  { key: "source", label: "Came from", kind: "text", filter: true },
];

const waitingColumns: SortColumn[] = [
  { key: "docketNo", label: "Docket", kind: "text" },
  { key: "enquiryDate", label: "Date", kind: "date" },
  { key: "why", label: "Why it waits", kind: "text", filter: true },
  { key: "emailSubject", label: "Mail subject", kind: "text" },
  { key: "emailId", label: "From", kind: "text" },
  { key: "party", label: "Party", kind: "text" },
  { key: "item", label: "Item", kind: "text" },
];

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

  const rows = enquiries.map((e) => ({
    docketNo: e.docketNo, heldBy: e.heldBy ?? null, enquiryDate: e.enquiryDate, party: e.party, utility: e.utility, type: e.type, item: e.item, tenderQty: e.tenderQty,
    priceBasis: e.priceBasis, alRate: e.alRate, cuRate: e.cuRate, quotationNo: e.quotationNo, quotationDate: e.quotationDate, contractNo: e.contractNo,
    lostOrScope: e.lostOrScope, accountHolder: e.accountHolder, allocatedTo: e.allocatedTo ?? UNALLOCATED, status: e.status,
    reverseAuction: e.reverseAuction === null ? null : e.reverseAuction ? "Yes" : "No", cvaValue: e.cvaValue, tenderRefNo: e.tenderRefNo,
    source: e.source === "mail" ? "Enquiry mail" : "Terminal",
  }));
  const waitingRows = waiting.map((e) => ({
    docketNo: e.docketNo, enquiryDate: e.enquiryDate, why: e.needsHumanWhy ?? "Not said", emailSubject: e.emailSubject, emailId: e.emailId, party: e.party, item: e.item,
  }));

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
          <FlowTable
            label="enquiries"
            columns={columns}
            rows={rows}
            rowKey="docketNo"
            lan={{ app: "terminal", numberKey: "docketNo" }}
            defaultSort={{ key: "enquiryDate", dir: "desc" }}
            initialFilters={initialFilters}
            empty="No enquiries in this period."
          />
        </Panel>
      </div>

      <Panel
        id="waiting"
        title={`Waiting for a person (${int(waiting.length)})`}
        subtitle="Enquiry mails the terminal was not sure about: they look like an old enquiry, or not a cable or conductor enquiry. A person decides in the terminal's Enquiry mails page."
        glyph="people"
      >
        {waiting.length ? (
          <FlowTable label="mails waiting for a person" columns={waitingColumns} rows={waitingRows} rowKey="docketNo" lan={{ app: "terminal", numberKey: "docketNo" }} defaultSort={{ key: "enquiryDate", dir: "asc" }} />
        ) : (
          <Empty>No enquiry mails are waiting for a person.</Empty>
        )}
      </Panel>
    </FlowPage>
  );
}
