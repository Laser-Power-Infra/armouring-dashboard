import { describe, expect, it } from "vitest";
import { adminPermission, can, onlyPath, isRole, NO_PERMISSION, PERMISSIONS, permissionsOf, ROLE_DEFS, ROLE_KEYS, roleLabel, rolesWith, type Permission } from "../../lib/access/roles";
import { ROLES as ASSISTANT_ROLES } from "../../lib/assistant/questions";
import { ROLE_RIGHTS, rightsOf } from "../../lib/factory/rights";
import { MISC_TABLES } from "../../lib/tables/defs-misc";

const u = (role: string) => ({ role });
const ALL = PERMISSIONS.map((p) => p.key);

describe("roles and permissions (draft)", () => {
  it("admin may do everything", () => {
    for (const p of ALL) expect(can(u("admin"), p)).toBe(true);
  });

  it("directors view everything, profit and comparatives, and the usage log, but change nothing", () => {
    for (const p of ["view.all", "view.profit", "view.comparatives", "view.costing", "view.usage"] as Permission[]) expect(can(u("director"), p)).toBe(true);
    expect(permissionsOf("director").filter((p) => p.startsWith("edit.") || p === "approve")).toEqual([]);
  });

  it("each business role has its key permissions and not the admin's", () => {
    const has: Record<string, Permission[]> = {
      costing: ["edit.costing", "edit.gtp", "edit.drum", "edit.freight", "edit.quotationNo", "view.costing"],
      quotation: ["edit.quotationStatus", "view.costing"],
      technical: ["edit.itemProposal", "edit.gtp", "view.costing"],
      tender: ["edit.tender", "view.costing"],
      enquiry: ["edit.enquiry", "edit.marketingInput"],
      it: ["edit.connections", "edit.system"],
    };
    for (const [role, list] of Object.entries(has)) {
      for (const p of list) expect(can(u(role), p), `${role} ${p}`).toBe(true);
      for (const p of ["edit.settings", "edit.users", "approve", "view.profit", "view.usage"] as Permission[]) expect(can(u(role), p), `${role} ${p}`).toBe(false);
    }
    expect(can(u("quotation"), "edit.costing")).toBe(false);
    expect(can(u("technical"), "edit.costing")).toBe(false);
    expect(can(u("enquiry"), "view.costing")).toBe(false);
    expect(can(u("it"), "edit.costing")).toBe(false);
  });

  it("settings and thresholds are the admin's only", () => {
    expect(rolesWith("edit.settings")).toEqual(["admin"]);
    expect(rolesWith("approve")).toEqual(["admin"]);
    expect(rolesWith("edit.users")).toEqual(["admin"]);
    expect(rolesWith("view.usage")).toEqual(["admin", "director"]);
    expect(rolesWith("edit.connections")).toEqual(["admin", "it"]);
  });

  it("the asset role sees car maintenance only (laser-tender ASSET)", () => {
    expect(permissionsOf("asset")).toEqual(["view.asset"]);
    expect(rolesWith("view.asset")).toEqual(["admin", "asset"]);
    expect(onlyPath("asset")).toBe("/asset");
    for (const r of ["admin", "director", "viewer", null]) expect(onlyPath(r)).toBeNull();
  });

  it("viewer, a signed-out reader and an unknown role may do nothing", () => {
    for (const p of ALL) {
      expect(can(u("viewer"), p)).toBe(false);
      expect(can(null, p)).toBe(false);
      expect(can(u("nobody"), p)).toBe(false);
    }
  });

  it("every role from before is kept, with its Factory rights unchanged and no new permission", () => {
    for (const r of ["viewer", "plant", "admin", "planner", "operator", "inspection"]) expect(isRole(r)).toBe(true);
    for (const r of ASSISTANT_ROLES) expect(ROLE_KEYS).toContain(r);
    expect(ROLE_RIGHTS).toEqual({
      admin: ["material", "steel", "samples", "rules", "drawings", "mails", "offers"],
      plant: ["material", "steel", "samples", "drawings"],
      planner: ["drawings", "mails", "offers"],
      operator: ["material", "steel"],
      inspection: ["samples"],
      viewer: [],
    });
    for (const r of ["plant", "planner", "operator", "inspection"]) expect(permissionsOf(r)).toEqual([]);
    // New roles get no Factory rights unless the admin gives them their own list.
    expect(rightsOf({ role: "director" })).toEqual([]);
    expect(rightsOf({ role: "director", factoryRights: ["drawings"] })).toEqual(["drawings"]);
  });

  it("every role lists known permissions once; every business role is labelled a draft", () => {
    expect(new Set(ROLE_KEYS).size).toBe(ROLE_KEYS.length);
    for (const r of ROLE_DEFS) {
      expect(new Set(r.permissions).size).toBe(r.permissions.length);
      for (const p of r.permissions) expect(ALL).toContain(p);
      expect(roleLabel(r.key).includes("MD Sir to confirm")).toBe(!r.legacy);
    }
    expect(roleLabel("director")).toBe("Director (draft – MD Sir to confirm)");
    expect(roleLabel("planner")).toBe("Planner");
  });

  it("admin pages: the usage log for view.usage, every other one for edit.users", () => {
    expect(adminPermission("/admin/usage")).toBe("view.usage");
    expect(adminPermission("/admin/usage/x")).toBe("view.usage");
    expect(adminPermission("/admin/users")).toBe("edit.users");
    expect(adminPermission("/admin/usagex")).toBe("edit.users");
    expect(can(u("director"), adminPermission("/admin/users"))).toBe(false);
    expect(can(u("director"), adminPermission("/admin/usage"))).toBe(true);
  });

  it("the usage table is for those who may view the log", () => {
    expect(MISC_TABLES["admin-usage"].roles).toEqual(["admin", "director"]);
  });

  it("says which permission is missing", () => {
    expect(NO_PERMISSION("edit.settings")).toContain('"Edit settings"');
  });
});
