import { describe, expect, it } from "vitest";
import { DEFAULT_DOC_RULES, docRulesFrom, docStatus, packingList } from "../../lib/sales/inspection-docs.ts";

describe("inspection documents", () => {
  it("are due 4 days before the inspection and overdue from that day", () => {
    const r = DEFAULT_DOC_RULES;
    expect(docStatus("2026-12-15", "2026-12-09", r, new Set())).toMatchObject({ dueOn: "2026-12-11", state: "Due", daysLeft: 2 });
    expect(docStatus("2026-12-15", "2026-12-11", r, new Set()).state).toBe("Overdue");
    expect(docStatus("2026-12-15", "2026-12-14", r, new Set(r.documents)).state).toBe("Ready");
  });
  it("reads saved rules and falls back to the defaults", () => {
    expect(docRulesFrom({ docLeadDays: 3, documents: ["A", " A ", ""] })).toEqual({ docLeadDays: 3, documents: ["A"] });
    expect(docRulesFrom(null)).toEqual(DEFAULT_DOC_RULES);
  });
});

describe("packing list", () => {
  it("keeps entered lengths and fills the rest at the TP length on the last date", () => {
    const p = packingList(1.2, "KM", [{ drumNo: "D1", lengthM: 480 }], 250, true);
    expect(p.drums.map((d) => [d.drumNo, d.lengthM])).toEqual([["D1", 480], ["TP-1", 250], ["TP-2", 250], ["TP-3", 220]]);
    expect([p.autoM, p.leftM]).toEqual([720, 0]);
  });
  it("leaves the rest to enter before the last date, or without a TP length", () => {
    expect(packingList(1, "KM", [], 250, false)).toMatchObject({ leftM: 1000, drums: [] });
    expect(packingList(1, "KM", [], null, true)).toMatchObject({ leftM: 1000, note: "No TP standard length in the MC-stage BOM: enter the drum lengths" });
  });
});
