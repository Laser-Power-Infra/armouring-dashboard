import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { tableProps } from "@/components/table/server-table";
import { TENDER_TABLES } from "@/lib/tables/defs-tender";
import { MAX_SUMMARY_WORDS } from "@/lib/tender/page-summary";
import { AdminPage } from "../_page";
import { PageStatusTable } from "./_table";

// laser-tender app/reports/page.tsx ?tab=status (:17-35, :47, :81): the desk pages and their summaries, edited by the admin.
export const metadata = { title: "Page status" };

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function PageStatusPage() {
  await connection();
  if (!can((await auth())?.user, "edit.users")) notFound();
  // def, not name: read per request, so a saved summary shows at once.
  const props = await tableProps({ def: TENDER_TABLES["tq-page-status"], machineCode: "ADMIN" });
  return (
    <AdminPage title="Page status" subtitle={`Every desk page with the summary shown under its title. Edit one in place: at most ${MAX_SUMMARY_WORDS} words; each change is logged.`}>
      <PageStatusTable props={props} />
    </AdminPage>
  );
}
