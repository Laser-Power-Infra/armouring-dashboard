import { describe, expect, it } from "vitest";
import { locate, pathOf, sideActive, sideFor } from "../lib/nav";

describe("navigation", () => {
  it("finds stage and sub-tab for plant pages and company-wide (/flow) pages", () => {
    expect(locate("kgp", "/kgp/club-run/inbox").sub?.label).toBe("Club & Run");
    expect(locate("kgp", "/kgp/factory").sub?.label).toBe("Factory home");
    expect(locate("kgp", "/kgp/factory/orders/P1").stage?.key).toBe("contract");
    expect(locate("kgp", "/flow/quotations").stage?.key).toBe("quotation");
    expect(locate("kgp", "/flow").sub?.label).toBe("Business Flow");
    expect(locate("dhulagori", "/dhulagori/capacity").stage?.key).toBe("production");
    expect(locate("kgp", "/kgp/connectors").stage).toBeNull();
  });

  it("draws a sidebar only where a sub-tab has pages", () => {
    expect(sideFor("kgp", "/kgp/cards/labour")?.map((i) => i.label)).toContain("Drum assembly");
    expect(sideFor("kgp", "/flow/profit")?.length).toBe(7);
    expect(sideFor("kgp", "/admin/users")?.map((i) => i.label)).toContain("Users");
    expect(sideFor("kgp", "/kgp/factory/orders")).toBeNull();
  });

  it("marks the sidebar entry shown, exact entries only on their own page", () => {
    const [plan, inbox] = sideFor("kgp", "/kgp/club-run")!;
    const q = new URLSearchParams();
    expect(sideActive("kgp", "/kgp/club-run", q, plan)).toBe(true);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, plan)).toBe(false);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, inbox)).toBe(true);
    expect(pathOf("kgp", { path: "/cards" })).toBe("/kgp/cards/production");
    expect(pathOf("kgp", { path: "/flow/tenders", abs: true })).toBe("/flow/tenders");
  });
});
