"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { buttonClass } from "@/components/ui/button";
import { DRAFT_NOTE, ROLE_DEFS, roleDef } from "@/lib/access/roles";
import { RIGHTS, rightsOf } from "@/lib/factory/rights";
import { dateTime } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";

const input = "h-8 rounded-control border border-line bg-surface px-2 text-label";
type Act = (f: FormData) => Promise<void>;

/** Users with their role, machine and Factory rights, each changed from its row. Admin only (page and table). */
export function UsersTable({ props, machines, setUser, setFactoryRights }: { props: ServerDataTableProps; machines: string[]; setUser: Act; setFactoryRights: Act }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        lastLoginAt: (r) => (r.lastLoginAt ? dateTime(new Date(String(r.lastLoginAt))) : "never"),
        role: (r) => (
          // Keyed by the stored values, so a save or a new page shows them.
          <form key={`${r.id}:${r.role}:${r.machine}`} action={setUser} className="flex flex-wrap items-center gap-1.5">
            <input type="hidden" name="id" value={String(r.id)} />
            <select name="role" defaultValue={String(r.role)} aria-label={`Role of ${r.email}`} title={roleDef(String(r.role)).description} className={input}>
              {[false, true].map((legacy) => (
                <optgroup key={String(legacy)} label={legacy ? "Earlier roles" : `Business roles – ${DRAFT_NOTE}`}>
                  {ROLE_DEFS.filter((x) => !!x.legacy === legacy).map((x) => (
                    <option key={x.key} value={x.key} title={x.description}>
                      {x.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select name="machine" defaultValue={String(r.machine ?? "")} aria-label={`Machine of ${r.email}`} className={input}>
              <option value="">No machine</option>
              {machines.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button className={buttonClass()}>Save</button>
          </form>
        ),
        factoryCustom: (r) => <FactoryRightsForm key={`${r.id}:${r.role}:${r.factoryCustom}:${r.factoryRights}`} user={r} action={setFactoryRights} />,
      }}
    />
  );
}

function FactoryRightsForm({ user, action }: { user: Row; action: Act }) {
  const custom = user.factoryCustom === true;
  const has = rightsOf({ role: String(user.role), factoryRights: custom ? String(user.factoryRights ?? "").split(",").filter(Boolean) : null });
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={String(user.id)} />
      <select name="mode" defaultValue={custom ? "custom" : "role"} aria-label={`Factory rights of ${user.email}`} className={input}>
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
