import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { ServerTable } from "@/components/table/server-table";
import { can, DRAFT_NOTE } from "@/lib/access/roles";
import { CLAUDE_WHO } from "@/lib/access/usage";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { AdminPage } from "../_page";

// The usage log (user, 10-Dec-26 item 2): sign-ins, page views and changes. Admin and directors (view.usage); proxy.ts
// keeps /admin/usage to them, the check below is the same rule at the data, and the table's `roles` at /api/tables.
export const metadata = { title: "Usage log" };

// Signed-in page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function UsagePage() {
  await connection();
  if (!can((await auth())?.user, "view.usage")) notFound();
  return (
    <AdminPage
      title="Usage log"
      subtitle={`Who signed in, which pages they opened and what they changed (old and new value), newest first. Changes made by Claude or a script show as "${CLAUDE_WHO}". Roles: ${DRAFT_NOTE}.`}
    >
      {/* def, not name: read per request, so a new row shows at once. */}
      <ServerTable def={MISC_TABLES["admin-usage"]} machineCode="ADMIN" />
    </AdminPage>
  );
}
