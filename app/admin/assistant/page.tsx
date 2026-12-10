import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { ServerTable } from "@/components/table/server-table";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { AdminPage } from "../_page";

// Ask-admin list (concept §3.1): questions the assistant could not answer, newest first. proxy.ts already keeps /admin
// to signed-in admins; the check below is the same rule at the data (and the table's `roles` at /api/tables).
export const metadata = { title: "Assistant questions" };

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function AssistantQuestionsPage() {
  await connection();
  if (!can((await auth())?.user, "edit.users")) notFound();
  return (
    <AdminPage title="Unanswered questions" subtitle="Questions the assistant could not answer, newest first.">
      {/* def, not name: read per request, so a new question shows at once. */}
      <ServerTable def={MISC_TABLES["admin-assistant"]} machineCode="ADMIN" />
    </AdminPage>
  );
}
