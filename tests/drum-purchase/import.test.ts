// Guide 1A.3: the one-time requisition import tidies dates, locations and names, and lists doubtful rows instead of hiding them.
import { describe, expect, it } from "vitest";
import { parseDate, parsePlant, parseRequisitions } from "../../lib/drum-purchase/import.ts";
import { flangeKey, kindOf, parseFlange } from "../../lib/drum-purchase/flange.ts";
import { leadDays, DEFAULT_SETTINGS, fittingDays } from "../../lib/drum-purchase/settings.ts";
import { planBacked } from "../../lib/drum-purchase/netting.ts";

describe("requisition import clean-up (1A.3)", () => {
  it("reads the sheet's date spellings day first, noting repairs; unreadable dates stay blank", () => {
    expect(parseDate("09/01/2026")).toEqual({ day: "2026-01-09", note: null });
    expect(parseDate("16-11-2026").day).toBe("2026-11-16");
    expect(parseDate("21.011.2026")).toEqual({ day: "2026-11-21", note: 'date "21.011.2026" read as month 11' });
    expect(parseDate("17-11-206").day).toBe("2026-11-17");
    expect(parseDate("15.052026").day).toBe("2026-05-15");
    expect(parseDate("1.1122026")).toEqual({ day: null, note: 'date "1.1122026" not readable' });
  });
  it("maps every spelling of the two plants", () => {
    for (const s of ["POLYPARK", "POLY PARK", "Polly park ", "POIY PARK"]) expect(parsePlant(s).plant).toBe("dhulagori");
    for (const s of ["KHARAGPUR", "KHARGPUR"]) expect(parsePlant(s)).toEqual({ plant: "kgp", note: null });
    expect(parsePlant("pp-KHARAGPUR")).toEqual({ plant: "kgp", note: 'location "pp-KHARAGPUR" read as Kharagpur' });
  });
  it("one spelling per requester; over-delivery still pending is listed, not imported silently; blank approval = not approved", () => {
    const head = ["For lock", "Date", "Req. No"];
    const row = (no: number, who: string, qty: number, del: string, status: string, appr: string) => ["D", "25.11.2026", String(no), who, "", 'WOODEN FLANGE-84 * 3+( 1 SEG)"C 32"', String(qty), "", "KHARAGPUR", "", "", del, "", "", status, "", appr];
    const { reqs, skipped } = parseRequisitions([head, row(418, "RONY  PACHAL ", 100, "638", "PENDING", "APPROVED"), row(434, "VIGGNA SRIKANT RAO", 10, "", "", ""), row(418, "X", 1, "", "", "")]);
    expect(reqs[0]).toMatchObject({ reqNo: 418, requester: "RONY PACHAL", delivered: 638, status: "PENDING", approval: "APPROVED" });
    expect(reqs[0].notes[0]).toMatch(/delivered 638 on 100/);
    expect(reqs[1]).toMatchObject({ reqNo: 434, approval: null, status: null, delivered: 0 });
    expect(skipped).toEqual(["Row 4: requisition #418 twice – first kept"]);
  });
});

describe("items and dates", () => {
  it("names C without its letter by the small thickness", () => {
    expect(flangeKey(parseFlange("wooden flange 43*13*2.25")!)).toBe("43×2.25 C13");
    expect(flangeKey(parseFlange("WOODEN FLANGE - 54X18X2.5")!)).toBe("54×2.5 C18");
    expect(flangeKey(parseFlange("WOODEN FLANGE 48 X 2.25 X 18")!)).toBe("48×2.25 C18");
    expect(kindOf("OUTER LEGGING 33\" X 22 MM HARD")).toBe("outer_batten");
    expect(kindOf("INNER LEGGINGS 32X30 MM HARD")).toBe("inner_batten");
  });
  it("flange delivery: 5 days per 100 pcs plus 2 days grace until the master has a row (Puja 12-Dec-26)", () => {
    expect(leadDays(100, null, "flange", DEFAULT_SETTINGS)).toBe(7);
    expect(leadDays(250, null, "flange", DEFAULT_SETTINGS)).toBe(17);
    expect(leadDays(250, { leadDays: 3, perQty: null }, "flange", DEFAULT_SETTINGS)).toBe(5);
    expect(leadDays(10, null, "outer_batten", DEFAULT_SETTINGS)).toBeNull();
  });
  it("outer batten fitting: 1 day per 1500 CFT, rounded up", () => {
    expect([1500, 3200, 0].map((c) => fittingDays(c, DEFAULT_SETTINGS))).toEqual([1, 3, 0]);
  });
  it("plan-backed while the running total of open requisitions stays within what the plan needs to buy", () => {
    const m = planBacked(
      [{ reqNo: 430, plant: "kgp", flange: "F", balance: 290 }, { reqNo: 422, plant: "kgp", flange: "F", balance: 4 }, { reqNo: 425, plant: "kgp", flange: "F", balance: 142 }],
      new Map([["kgp|F", 170]]),
    );
    expect([...m]).toEqual([[422, true], [425, true], [430, false]]);
  });
});
