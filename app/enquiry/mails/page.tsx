import { connection } from "next/server";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { CheckMailButton, MailTable } from "../_tables";
import { mayWriteEnquiry } from "../_access";

export const metadata = { title: "Enquiry desk · Enquiry mails" };
export const instant = false;
export const maxDuration = 300; // "Check mail now" runs the same ingest as the scheduled job

// laser-tender app/enquiries/mails/page.tsx:9-15. `label` is the status as the shared table shows it (defs-tender tq-enquiry-mails).
const VIEWS = {
  review: { label: "To review", status: "review", about: "Mails the dashboard would not decide alone: they look like an existing enquiry, or the AI judged them not to be a new cable or conductor enquiry." },
  created: { label: "Created", status: "created", about: "Enquiries the dashboard created from mail, after checking that none existed." },
  linked: { label: "Linked", status: "linked", about: "Mails that belong to an enquiry that already existed." },
  waiting: { label: "Waiting", status: "new", about: "New mails not read yet: they are read at the next run." },
  ignored: { label: "Ignored", status: "ignored", about: "Mails a person set aside." },
} as const;
type View = keyof typeof VIEWS;
const isView = (v: unknown): v is View => typeof v === "string" && Object.hasOwn(VIEWS, v);

/** Enquiry mails read from the Email Dashboard (guideline 27 Nov 2026, sections 3.1 to 3.3), one view per status. */
export default async function EnquiryMailsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  await connection();
  const user = await requireFlowUser("/enquiry/mails");
  const mayWrite = mayWriteEnquiry(user);
  const show = (await searchParams).show;
  const view: View = isView(show) ? show : "review";

  const [counts, today] = await Promise.all([
    db.$queryRawUnsafe<{ status: string; n: number }[]>("SELECT status, count(*)::int AS n FROM enquiry_mail GROUP BY 1").then((r) => Object.fromEntries(r.map((x) => [x.status, x.n]))),
    // laser-tender mails/page.tsx:33: "today" in India
    db
      .$queryRawUnsafe<{ n: number; cost: number; mails: number }[]>(
        `SELECT count(*) FILTER (WHERE extracted_at IS NOT NULL)::int AS n, coalesce(sum(cost_usd) FILTER (WHERE extracted_at IS NOT NULL), 0)::float8 AS cost, count(*)::int AS mails
         FROM enquiry_mail WHERE (first_seen_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
      )
      .then((r) => r[0]),
  ]);
  const table = await tableProps({ name: "tq-enquiry-mails", machineCode: "FLOW", plant: "kgp", initialFilters: { status: [VIEWS[view].label] } });

  return (
    <FlowFrame>
      <FlowPage
        title="Enquiry mails"
        subtitle={VIEWS[view].about}
        actions={
          <LinkSwitch
            label="Show"
            current={view}
            options={(Object.keys(VIEWS) as View[]).map((v) => ({ value: v, label: `${VIEWS[v].label} (${counts[VIEWS[v].status] ?? 0})`, href: `/enquiry/mails?show=${v}` }))}
          />
        }
      >
        <div className="flex flex-wrap items-center gap-4 text-label text-ink-2">
          {mayWrite && <CheckMailButton />}
          <span>
            Today: {today.mails} mail{today.mails === 1 ? "" : "s"} received, {today.n} read by AI, cost US$ {Number(today.cost).toFixed(4)}.
            {mayWrite ? "" : " Acting on mails needs an enquiry or tender role."}
          </span>
        </div>
        <MailTable key={view} props={table} mayWrite={mayWrite} />
      </FlowPage>
    </FlowFrame>
  );
}
