import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { ROLES } from "@/lib/assistant/questions";
import { db } from "@/lib/db";
import { RIGHTS, ROLE_RIGHTS } from "@/lib/factory/rights";
import { tableProps } from "@/components/table/server-table";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { UsersTable } from "./_users-table";
import { setFactoryRights, setUser } from "./actions";
import { AdminPage } from "../_page";

// Users, their role and machine. The role decides what the assistant answers (admin = the MD's rights everywhere).
export const metadata = { title: "Users" };

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  await connection();
  if ((await auth())?.user?.role !== "admin") notFound();
  const err = (await searchParams).err;
  const [props, machines] = await Promise.all([
    // def, not name: read per request (a role change shows at once), and the API serves it to admins only (roles).
    tableProps({ def: MISC_TABLES["admin-users"], machineCode: "ADMIN" }),
    db.c5Machine.findMany({ orderBy: { seq: "asc" }, select: { machine: true } }),
  ]);
  const label = (k: string) => RIGHTS.find((r) => r.key === k)?.label ?? k;
  const roleDefaults = Object.entries(ROLE_RIGHTS)
    .map(([role, rs]) => `${role}: ${rs.length ? rs.map(label).join(", ") : "none"}`)
    .join("; ");
  return (
    <AdminPage
      title="Users"
      subtitle={`Operators and inspectors see only their own machine in the assistant; other roles may ask about any machine. Everyone signed in can view the Factory tab; Factory rights decide who can enter or change things there. Role defaults: ${roleDefaults}.`}
    >
      {err && <p role="alert" className="rounded-control border border-critical px-3 py-2 text-label text-critical">{String(err)}</p>}
      <UsersTable props={props} roles={ROLES} machines={machines.map((m) => m.machine)} setUser={setUser} setFactoryRights={setFactoryRights} />
    </AdminPage>
  );
}
