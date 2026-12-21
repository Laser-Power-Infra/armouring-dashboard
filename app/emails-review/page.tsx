import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { NotConnected } from "@/components/ui/not-connected";
import { Stat } from "@/components/ui/panel";
import { fullAccess } from "@/lib/access/roles";
import { indiaToday, loadReviewDocuments, loadReviewMails, TRIAGE_SHEET } from "@/lib/emails-review/data";
import { reviewCounts } from "@/lib/emails-review/rows";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { MAIL_MAPPING_SHEET } from "@/lib/flow/sources/mail-trail";
import { int } from "@/lib/format";
import type { TableName } from "@/lib/tables/defs";
import { requireFlowUser } from "../flow/_auth";
import { saveFollowupType } from "./actions";
import { FlowFrame } from "../flow/_frame";

export const metadata = { title: "Emails review" };
export const instant = false;

const TABS: { id: string; label: string; table: TableName }[] = [
  { id: "open", label: "Needs action", table: "emails-open" },
  { id: "forwarded", label: "Forwarded", table: "emails-forwarded" },
  { id: "all", label: "All mails", table: "emails-all" },
  { id: "documents", label: "Documents", table: "emails-documents" },
  { id: "whatsapp", label: "WhatsApp Tasks", table: "emails-whatsapp-tasks" },
  { id: "whatsapp-types", label: "Follow-up types", table: "emails-whatsapp-types" },
  { id: "whatsapp-log", label: "WhatsApp log", table: "emails-whatsapp" },
];
const isWhatsApp = (id: string) => id.startsWith("whatsapp");

/** How many numbered WhatsApp records stand in each status (the table's own filters do the rest). */
async function taskCounts() {
  const rows = (await prismaDb(db).query(`SELECT status, count(*)::int AS n FROM wa_followup GROUP BY status`)).rows as { status: string; n: number }[];
  const n = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  return { waiting: n("waiting"), replied: n("replied"), superseded: n("superseded"), unsent: n("queued") };
}

/** Every mail logged by the triage, and the documents saved from mails (Puja, 17-Dec-26). Read-only: nothing here writes to the sheets or the mailbox. */
export default async function EmailsReviewPage({ searchParams }: PageProps<"/emails-review">) {
  await connection();
  const user = await requireFlowUser("/emails-review");
  if (!fullAccess(user.role)) notFound();
  const { tab } = await searchParams;
  const at = TABS.find((t) => t.id === tab) ?? TABS[0];
  const documents = at.id === "documents";
  const whatsapp = isWhatsApp(at.id);
  const sheet = documents ? MAIL_MAPPING_SHEET.name : TRIAGE_SHEET.name;

  // Read here first, so a sheet that cannot be opened shows as a message instead of an error page.
  let counts: ReturnType<typeof reviewCounts> | null = null;
  let failed = false;
  let tasks: Awaited<ReturnType<typeof taskCounts>> | null = null;
  try {
    if (whatsapp) tasks = await taskCounts().catch(() => null); // the WhatsApp tabs do not read the mail sheets
    else if (documents) await loadReviewDocuments();
    else counts = reviewCounts(await loadReviewMails(), indiaToday());
  } catch (e) {
    console.error("[emails review]", e);
    failed = true;
  }

  return (
    <FlowFrame>
      <FlowPage title="Emails review" subtitle={whatsapp ? "Each query, message or suggestion the AI team sends to Puja's WhatsApp is one numbered message (No. L-0001) and one row here. Reply starting with the number. An HR reply pending is sent again every day under a new number." : `Mails logged by the inbox triage, and the documents saved from them. Read live from the sheet "${sheet}". Days open and Due are worked out here from the mail date and the Action Rules tab.`}>
        {tasks && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-panel border border-line-2 bg-surface px-4 py-3 sm:grid-cols-4">
            <Stat label="Waiting" value={int(tasks.waiting)} />
            <Stat label="Replied" value={int(tasks.replied)} />
            <Stat label="Superseded" value={int(tasks.superseded)} />
            <Stat label="Not sent yet" value={int(tasks.unsent)} />
          </div>
        )}
        {counts && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-panel border border-line-2 bg-surface px-4 py-3 sm:grid-cols-4">
            <Stat label="Needs action" value={int(counts.open)} />
            <Stat label="To escalate" value={int(counts.escalate)} />
            <Stat label="Open complaints" value={int(counts.complaints)} />
            <Stat label="Logged today" value={int(counts.today)} />
          </div>
        )}
        <InnerTabs label="Emails review" tabs={TABS} current={at.id} href={(t) => `?tab=${t.id}`} />
        {failed ? (
          <NotConnected message={`The sheet "${sheet}" could not be read.`}>Share it, view only, with the dashboard&apos;s Google service account. The rows show once it is shared.</NotConnected>
        ) : (
          <ServerTable name={at.table} machineCode="EMAILS" plant="kgp" edit={at.id === "whatsapp-types" ? { key: "id", save: saveFollowupType } : undefined} />
        )}
      </FlowPage>
    </FlowFrame>
  );
}
