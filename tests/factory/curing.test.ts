import { describe, expect, it } from "vitest";
import { hotSetSummary, statusText, type CuringRow } from "../../lib/curing/hotset.ts";

const row = (r: Partial<CuringRow>): CuringRow => ({ drumNo: "879", line: "Sioplas 4", prodOrders: ["P126Y-00308"], unloadDate: new Date("2026-12-01"), cycleNo: 1, curingStartAt: null, curingEndAt: null, plannedHrs: null, actualHrs: null, timeCheck: null, status: null, result: null, hotSetPct: null, permanentSetPct: null, testedAt: null, ...r });

describe("curing and hot set", () => {
  it("the typed result wins over the status", () => {
    expect(statusText(row({ result: "PASS", status: "AWAITING_TEST" }))).toBe("Hot set passed");
    expect(statusText(row({ result: "FAIL" }))).toBe("Hot set failed");
    expect(statusText(row({ status: "TEST_OVERDUE" }))).toBe("Hot set overdue");
    expect(statusText(row({ curingStartAt: new Date() }))).toBe("In curing");
  });
  it("counts the latest cycle of each drum only", () => {
    const s = hotSetSummary([
      row({ cycleNo: 1, result: "FAIL" }),
      row({ cycleNo: 2, result: "PASS" }),
      row({ drumNo: "880", result: null, timeCheck: "UNDER_CURED" }),
      row({ drumNo: "881", result: "FAIL" }),
    ]);
    expect(s).toEqual({ drums: 3, passed: 1, failed: 1, waiting: 1, underCured: 1 });
  });
});
