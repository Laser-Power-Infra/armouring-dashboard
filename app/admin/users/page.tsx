import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { buttonClass } from "@/components/ui/button";
import { ROLES } from "@/lib/assistant/questions";
import { db } from "@/lib/db";
import { RIGHTS, ROLE_RIGHTS, rightsOf } from "@/lib/factory/rights";
import { dateTime } from "@/lib/format";
import { setFactoryRights, setUser } from "./actions";

// Users, their role and machine. The role decides what the assistant answers (admin = the MD's rights everywhere).
export const metadata = { title: "Users" };

const input = "h-8 rounded-control border border-line bg-surface px-2 text-label";

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  await connection();
  if ((await auth())?.user?.role !== "admin") notFound();
  const err = (await searchParams).err;
  const [users, machines] = await Promise.all([
    db.user.findMany({ orderBy: { email: "asc" }, select: { id: true, email: true, name: true, role: true, machine: true, lastLoginAt: true, factoryRights: true, factoryCustom: true } }),
    db.c5Machine.findMany({ orderBy: { seq: "asc" }, select: { machine: true } }),
  ]);
  const cell = "border-b border-line-2 px-3 py-2 align-middle";
  const label = (k: string) => RIGHTS.find((r) => r.key === k)?.label ?? k;
  const roleDefaults = Object.entries(ROLE_RIGHTS)
    .map(([role, rs]) => `${role}: ${rs.length ? rs.map(label).join(", ") : "none"}`)
    .join("; ");
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-body font-semibold">Users</h1>
      <p className="text-caption text-ink-2">Operators and inspectors see only their own machine in the assistant. Other roles may ask about any machine.</p>
      <p className="text-caption text-ink-2">
        Everyone signed in can view the Factory tab; Factory rights decide who can enter or change things there. Role defaults ({roleDefaults}).
      </p>
      {err && <p className="rounded-control border border-critical px-3 py-2 text-label text-critical">{String(err)}</p>}
      <table className="w-full border-collapse text-label">
        <thead>
          <tr className="text-left text-caption text-ink-2">
            {["User", "Last sign-in", "Role and machine", "Factory rights"].map((h) => (
              <th key={h} className={`${cell} font-normal`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td className={cell}>
                <div>{u.name ?? u.email}</div>
                <div className="text-caption text-ink-2">{u.email}</div>
              </td>
              <td className={`${cell} whitespace-nowrap`}>{u.lastLoginAt ? dateTime(u.lastLoginAt) : "never"}</td>
              <td className={cell}>
                <form action={setUser} className="flex flex-wrap items-center gap-1.5">
                  <input type="hidden" name="id" value={u.id} />
                  <select name="role" defaultValue={u.role} aria-label={`Role of ${u.email}`} className={input}>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select name="machine" defaultValue={u.machine ?? ""} aria-label={`Machine of ${u.email}`} className={input}>
                    <option value="">No machine</option>
                    {machines.map((m) => (
                      <option key={m.machine} value={m.machine}>
                        {m.machine}
                      </option>
                    ))}
                  </select>
                  <button className={buttonClass()}>Save</button>
                </form>
              </td>
              <td className={cell}>
                <FactoryRightsForm user={u} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FactoryRightsForm({ user }: { user: { id: string; email: string; role: string; factoryRights: string[]; factoryCustom: boolean } }) {
  const has = rightsOf({ role: user.role, factoryRights: user.factoryCustom ? user.factoryRights : null });
  return (
    <form action={setFactoryRights} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={user.id} />
      <select name="mode" defaultValue={user.factoryCustom ? "custom" : "role"} aria-label={`Factory rights of ${user.email}`} className={input}>
        <option value="role">Same as role</option>
        <option value="custom">Own list</option>
      </select>
      {RIGHTS.map((r) => (
        <label key={r.key} title={r.hint} className="flex items-center gap-1 whitespace-nowrap">
          <input type="checkbox" name="right" value={r.key} defaultChecked={has.includes(r.key)} />
          {r.label}
        </label>
      ))}
      <button className={buttonClass()}>Save</button>
    </form>
  );
}
