import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, enquiryToQuoteDays, followUpDue, recostState, rulesFrom, uicSuggestion, vaBand, vaOf, validityDays, workingDaysBetween } from "../../lib/flow/rules.ts";

describe("flow rules (Puja 10-Dec-26, MD to confirm)", () => {
  it("VA bands: ≥ 6 OK, 3–6 Puja review, < 3 or below break-even MD approval", () => {
    expect(vaBand(6, false)).toBe("OK");
    expect(vaBand(5.9, false)).toBe("Puja review");
    expect(vaBand(3, false)).toBe("Puja review");
    expect(vaBand(2.9, false)).toBe("MD approval");
    expect(vaBand(12, true)).toBe("MD approval");
    expect(vaBand(null, false)).toBeNull();
    expect(vaOf(4, 2)).toBe(6);
    expect(vaOf(0.18, null)).toBe(18); // sheets keep 18 % as 0.18
    expect(vaOf(0.04, 0.02)).toBe(6);
    expect(vaOf(null, null)).toBeNull();
  });
  it("UIC suggestion only for UIC earthwire / stay / barbed", () => {
    expect(uicSuggestion("UIC purchase enquiry – GI earthwire 7/3.15")).toMatch(/Rs 2–3\/kg/);
    expect(uicSuggestion("ACSR Panther conductor")).toBeNull();
  });
  it("validity: asked days first, else firm 15 / PV 30; sent offers never touched", () => {
    expect(validityDays("FIRM", null)).toBe(15);
    expect(validityDays("VARIABLE", null)).toBe(30);
    expect(validityDays("FIRM", 90)).toBe(90);
    expect(recostState("2026-11-01", false, "2026-12-10", 15).action).toMatch(/recost draft/);
    expect(recostState("2026-11-01", true, "2026-12-10", 15).action).toMatch(/never touched/);
    expect(recostState("2026-12-01", false, "2026-12-10", 15).expired).toBe(false);
  });
  it("working days: Mon–Sat, holidays stop the timer", () => {
    // Fri 11-Dec-26 → Mon 14-Dec-26: Sat 12 counts, Sun 13 does not, Mon 14 counts.
    expect(workingDaysBetween("2026-12-11", "2026-12-14")).toBe(2);
    expect(workingDaysBetween("2026-12-11", "2026-12-14", { ...DEFAULT_RULES, holidays: ["2026-12-12"] })).toBe(1);
    expect(workingDaysBetween("2026-12-14", "2026-12-14")).toBe(0);
    expect(enquiryToQuoteDays()).toBe(4);
    expect(followUpDue("2026-12-01", "2026-12-09")).toBe(true);
    expect(followUpDue("2026-12-07", "2026-12-09")).toBe(false);
  });
  it("stored rules override defaults field by field", () => {
    const r = rulesFrom({ va: { okPct: 7 }, holidays: ["2026-12-25", "bad"] });
    expect(r.va).toEqual({ okPct: 7, reviewPct: 3, uicExtraRsPerKg: [2, 3] });
    expect(r.holidays).toEqual(["2026-12-25"]);
    expect(rulesFrom(null)).toEqual(DEFAULT_RULES);
  });
});
