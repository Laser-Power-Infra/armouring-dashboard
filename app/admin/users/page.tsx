import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { can, DRAFT_NOTE, PERMISSIONS, ROLE_DEFS, type Permission } from "@/lib/access/roles";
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

const permissionLabel = (k: Permission) => PERMISSIONS.find((p) => p.key === k)?.label ?? k;

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  await connection();
  if (!can((await auth())?.user, "edit.users")) notFound();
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
      <UsersTable props={props} machines={machines.map((m) => m.machine)} setUser={setUser} setFactoryRights={setFactoryRights} />
      <section aria-labelledby="roles-title" className="space-y-2 rounded-control border border-line bg-surface px-4 py-3">
        <h2 id="roles-title" className="text-label font-semibold">
          Roles <span className="font-normal text-warning">– {DRAFT_NOTE}</span>
        </h2>
        <ul className="space-y-1 text-label">
          {ROLE_DEFS.map((r) => (
            <li key={r.key}>
              <span className="font-medium">{r.label}</span>
              {r.who && <span className="text-ink-2"> ({r.who})</span>}: {r.description}
              {!r.legacy && <span className="text-caption text-ink-2"> Permissions: {r.permissions.length ? r.permissions.map(permissionLabel).join(", ") : "none (read only)"}.</span>}
            </li>
          ))}
        </ul>
      </section>
    </AdminPage>
  );
}
