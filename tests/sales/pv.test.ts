import { describe, expect, it } from "vitest";
import { deliveryDate, parseSchedule, pvAdvice, scheduleEnd } from "../../lib/sales/pv.ts";

const D = (s: string) => new Date(`${s}T00:00:00Z`);
const v = (pvType: string | null, rateType: string | null = "VARIABLE") => ({ rateType, pvType });

describe("pvAdvice", () => {
  it("PVD: offer date − 30 days sets the index month, and names the first offer date of the next month", () => {
    const a = pvAdvice(v("PVD"), D("2026-09-24"), D("2026-12-31"));
    expect(a.indexDate).toEqual(D("2026-08-25"));
    expect(a.nextMonthFrom).toEqual(D("2026-10-01"));
    expect(a.short).toMatch(/^PVD · Aug 2026 index$/);
  });
  it("PVG uses 15 days", () => {
    const a = pvAdvice(v("PVG"), D("2026-09-10"), null);
    expect(a.indexDate).toEqual(D("2026-08-26"));
    expect(a.nextMonthFrom).toEqual(D("2026-09-16"));
  });
  it("advises no later date when the next month falls past the schedule end", () => {
    const a = pvAdvice(v("PVD"), D("2026-09-24"), D("2026-09-28"));
    expect(a.nextMonthFrom).toBeNull();
    expect(a.text).toMatch(/waiting does not help/);
  });
  it("says so when the offer is already past the schedule end", () => {
    const a = pvAdvice(v("PVD"), D("2026-10-24"), D("2026-03-31"));
    expect(a.nextMonthFrom).toBeNull();
    expect(a.text).toMatch(/after the schedule end 2026-03-31/);
  });
  it("dispatch and inspection-entry codes point to the date that matters", () => {
    expect(pvAdvice(v("PV4"), D("2026-09-24"), null).short).toBe("PV4: plan the dispatch");
    expect(pvAdvice(v("PV8"), D("2026-09-24"), null).short).toBe("PV8: plan the inspection entry");
  });
  it("never guesses an unknown code or offset", () => {
    expect(pvAdvice(v("PVX"), D("2026-09-24"), null).short).toBe("PVX: rule not known");
    expect(pvAdvice(v("PVE"), D("2026-09-24"), null).short).toBe("PVE: offset not known");
  });
  it("firm needs no PV; a mismatch between rate type and code is flagged", () => {
    expect(pvAdvice(v(null, "FIRM"), null, null)).toMatchObject({ short: "Firm", check: false });
    expect(pvAdvice(v("PVD", "FIRM"), null, null).check).toBe(true);
    expect(pvAdvice(v(null), null, null).check).toBe(true);
  });
});

describe("schedule", () => {
  it("reads the ERP plan schedule and takes its last date", () => {
    expect(parseSchedule("28-FEB-25-25.7,30-APR-25-94.238,bad")).toEqual([
      { date: D("2025-02-28"), qty: 25.7 },
      { date: D("2025-04-30"), qty: 94.238 },
    ]);
    expect(scheduleEnd("28-FEB-25-25.7,31-MAR-26-149,30-APR-25-94.238", null)).toEqual(D("2026-03-31"));
  });
  it("falls back to the delivery terms' date", () => {
    expect(scheduleEnd(null, "WITHIN 15.09.2026")).toEqual(D("2026-09-15"));
    expect(deliveryDate("WITHIN 31-02-2026")).toBeNull();
    expect(deliveryDate("AS PER SCHEDULE")).toBeNull();
  });
});
