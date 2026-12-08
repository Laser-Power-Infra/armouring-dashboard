import { describe, expect, it } from "vitest";
import { RIGHTS, ROLE_RIGHTS, can, isRight, rightsOf } from "../../lib/factory/rights.ts";

const ALL = RIGHTS.map((r) => r.key);

describe("rightsOf", () => {
  it("gives admin every right, even with an own list", () => {
    expect(rightsOf({ role: "admin" })).toEqual(ALL);
    expect(rightsOf({ role: "admin", factoryRights: [] })).toEqual(ALL);
  });

  it("follows the role's defaults when there is no own list", () => {
    expect(rightsOf({ role: "plant" })).toEqual(ROLE_RIGHTS.plant);
    expect(rightsOf({ role: "planner", factoryRights: null })).toEqual(["drawings", "mails", "offers", "inspdocs", "delivery"]);
    expect(rightsOf({ role: "inspection" })).toEqual(["samples", "inspdocs"]);
  });

  it("uses the own list instead of the role's", () => {
    expect(rightsOf({ role: "plant", factoryRights: ["mails"] })).toEqual(["mails"]);
    expect(rightsOf({ role: "operator", factoryRights: [] })).toEqual([]);
    expect(rightsOf({ role: "viewer", factoryRights: ["rules", "samples"] })).toEqual(["rules", "samples"]);
  });

  it("drops unknown strings", () => {
    expect(rightsOf({ role: "viewer", factoryRights: ["steel", "bogus", ""] })).toEqual(["steel"]);
    expect(isRight("bogus")).toBe(false);
    expect(isRight("material")).toBe(true);
  });

  it("gives viewers, unknown roles and no user nothing", () => {
    expect(rightsOf({ role: "viewer" })).toEqual([]);
    expect(rightsOf({ role: "stranger" })).toEqual([]);
    expect(rightsOf({ role: null })).toEqual([]);
    expect(rightsOf(null)).toEqual([]);
    expect(rightsOf(undefined)).toEqual([]);
  });
});

describe("can", () => {
  it("checks one right", () => {
    expect(can({ role: "operator" }, "steel")).toBe(true);
    expect(can({ role: "operator" }, "rules")).toBe(false);
    expect(can({ role: "operator", factoryRights: ["rules"] }, "rules")).toBe(true);
    expect(can({ role: "admin" }, "rules")).toBe(true);
    expect(can(null, "material")).toBe(false);
  });
});
