import { describe, expect, it } from "vitest";
import { day, FLOW_TABLES, flowKey, gapRow, holderRows, profitRows, responseStats, tenderRow, tenderTabs } from "../../lib/tables/defs-flow";
import { TABLES } from "../../lib/tables/defs";

type Any = never;

describe("flow tables", () => {
  it("are for signed-in readers only, like the /flow pages", () => {
    for (const def of Object.values(FLOW_TABLES)) expect(def.roles, def.name).toEqual([]);
  });
  it("are registered under their own name", () => {
    for (const [name, def] of Object.entries(FLOW_TABLES)) {
      expect(def.name).toBe(name);
      expect(TABLES[name as keyof typeof TABLES]).toBe(def);
    }
  });
  it("carry the view as a query string, without blanks", () => {
    expect(flowKey({ period: "3m", tab: undefined, person: "A&B" })).toBe("period=3m&person=A%26B");
    expect(flowKey({})).toBe("");
  });
  it("keep only days in day columns", () => {
    expect(day("2026-12-01T10:00:00Z")).toBe("2026-12-01");
    expect(day("Extended")).toBeNull();
    expect(day(null)).toBeNull();
  });
});

describe("tenders", () => {
  const base = { tenderVrno: "TM1", tenderRefNo: null, vrDate: "2026-11-02", approvals: null, participation: null, won: null } as Any;
  it("says Not connected when the tender dashboard has nothing", () => {
    const r = tenderRow(base);
    expect(r.assignedTo).toBe("Not connected");
    expect(r.value).toBeNull();
    expect(r.kitKey).toBe("TM1");
    expect(r.result).toBe("Open");
  });
  it("quotation pending: APM yes, taking part, no quotation on its docket", () => {
    const t = { ...(base as object), approvals: { app: null, aps: null, apm: "Yes" }, participation: "Post", docketNo: "ENQ-1" } as Any;
    expect(tenderTabs([{ docketNo: "ENQ-1", quotationNo: null }]).inTab.qtn(t)).toBe(true);
    expect(tenderTabs([{ docketNo: "ENQ-1", quotationNo: "LQ1" }]).inTab.qtn(t)).toBe(false);
  });
});

describe("profit, response, holders", () => {
  it("profit: worst first, then the lowest margin", () => {
    const p = (key: string, status: string, margin: number | null) =>
      ({ key, label: key, status, margin, revenue: 1, rmCost: 0, freight: 0, marginPct: null, quotedMarginPct: null, coveragePct: null, sources: [] }) as Any;
    expect(profitRows([p("a", "Enough profit", 5), p("b", "Loss", -1), p("c", "Loss", -9)]).map((r) => r.key)).toEqual(["c", "b", "a"]);
  });
  it("response: median and 90% of this month's enquiry → quotation, slowest person first", () => {
    const c = (owner: string, days: number) => ({ gapId: "enqToQuote", open: false, to: "2026-12-05", owner, days }) as Any;
    const s = responseStats([c("A", 1), c("A", 3), c("B", 10), { ...(c("B", 99) as object), to: "2026-11-30" } as Any], "2026-12");
    expect(s.all).toEqual({ n: 3, median: 3, p90: 10 });
    expect(s.people.map((p) => p.p)).toEqual(["B", "A"]);
  });
  it("gaps: MD to give when no limit", () => {
    expect(gapRow({ key: "k", gap: "g", stage: 2, party: null, from: "2026-12-01", to: null, open: true, days: 2.26, ball: "Us", owner: null, limitDays: null, status: "Late" } as Any)).toMatchObject({
      stage: "2 Quotation",
      state: "Open",
      days: 2.3,
      limitDays: "MD to give",
    });
  });
  it("holders: most late first, then most held", () => {
    const h = (name: string, late: number, held: number) => ({ name, function: null, late, held, oldestDays: 1.6, escalation: "On time" }) as Any;
    const rows = holderRows([h("a", 0, 9), h("b", 2, 1), h("c", 0, 10)]);
    expect(rows.map((r) => r.name)).toEqual(["b", "c", "a"]);
    expect(rows[0].oldestDays).toBe(2);
  });
});
