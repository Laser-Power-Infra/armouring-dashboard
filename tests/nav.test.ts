import { describe, expect, it } from "vitest";
import { locate, pathOf, sideActive, sideFor, sideTabOf, stages } from "../lib/nav";

describe("navigation", () => {
  it("finds stage and sub-tab for plant pages and company-wide (/flow) pages", () => {
    expect(locate("kgp", "/kgp/club-run/inbox").sub?.label).toBe("Club & Run");
    expect(locate("kgp", "/kgp/factory").sub?.label).toBe("Factory home");
    expect(locate("kgp", "/kgp/factory/orders/P1").stage?.key).toBe("contract");
    expect(locate("kgp", "/flow/quotations").stage?.key).toBe("quotation");
    expect(locate("kgp", "/flow").stage).toBeNull();
    expect(sideTabOf("kgp", "/flow/profit")?.label).toBe("Flow overview");
    expect(sideTabOf("kgp", "/flow/enquiries")).toBeNull();
    expect(locate("dhulagori", "/dhulagori/capacity").stage).toBeNull(); // extra pages hidden from nav (user, 12-Dec-26)
    expect(locate("kgp", "/kgp/connectors").stage).toBeNull();
  });

  it("sidebar: the stage's sub-processes, their sub-tabs under them", () => {
    const prod = sideFor("kgp", "/kgp/cards/labour")!;
    expect(prod.map((i) => i.label)).toContain("Club & Run");
    expect(prod.find((i) => i.label === "Cards")?.children?.map((i) => i.label)).toContain("Drum assembly");
    expect(sideFor("kgp", "/flow/profit")?.length).toBe(4);
    expect(sideFor("kgp", "/admin/users")?.map((i) => i.label)).toContain("Users");
    expect(sideFor("kgp", "/kgp/factory/orders")?.map((i) => i.label)).toContain("Orders");
  });

  it("lists a page once: no sub-process repeats a label within its stage", () => {
    for (const s of stages()) {
      const labels = s.subs.flatMap((t) => [t.label, ...(t.side ?? []).map((i) => i.label)]);
      expect(new Set(labels).size, s.key).toBe(labels.length);
    }
  });

  it("marks the sidebar entry shown, exact entries only on their own page", () => {
    const [plan, inbox] = sideFor("kgp", "/kgp/club-run")!.find((i) => i.label === "Club & Run")!.children!;
    const q = new URLSearchParams();
    expect(sideActive("kgp", "/kgp/club-run", q, plan)).toBe(true);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, plan)).toBe(false);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, inbox)).toBe(true);
    expect(pathOf("kgp", { path: "/cards" })).toBe("/kgp/cards/production");
    expect(pathOf("kgp", { path: "/flow/tenders", abs: true })).toBe("/flow/tenders");
  });
});
