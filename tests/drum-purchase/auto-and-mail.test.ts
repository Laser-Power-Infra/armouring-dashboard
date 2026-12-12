import { describe, expect, it } from "vitest";
import { autoPlan } from "../../lib/drum-purchase/auto.ts";
import { flagMail } from "../../lib/drum-purchase/flag-mail.ts";
import type { BoardRow } from "../../lib/drum-purchase/netting.ts";
import type { CheckRow, Unmapped } from "../../lib/drum-purchase/production.ts";

const row = (code: string, purchase: number): BoardRow =>
  ({ code, name: `FLANGE ${code}`, cardNeed: 0, planNeed: 0, need: 0, stock: 0, otherStock: 0, otherNeed: 0, transferIn: 0, toBuy: purchase, open: 0, purchase, spare: 0, readyBy: "2026-12-20", needBy: "2026-12-18", orderBy: "2026-12-11", leadDays: 7, status: "Short", refs: "" }) as BoardRow;

describe("system drum indents (never by hand)", () => {
  it("raises one indent per flange still to arrange, follows the plan until approved, withdraws what is no longer needed", () => {
    const p = autoPlan([row("A", 170), row("B", 40.2), row("C", 0), row("D", 12)], [
      { reqNo: 500, itemCode: "B", qty: 30 }, // plan grew: 41
      { reqNo: 501, itemCode: "C", qty: 20 }, // nothing left: withdrawn
      { reqNo: 502, itemCode: "D", qty: 12 }, // unchanged
      { reqNo: 503, itemCode: "D", qty: 5 }, // second indent for one flange: withdrawn
      { reqNo: 504, itemCode: "Z", qty: 8 }, // flange no longer on the board: withdrawn
    ]);
    expect(p.create).toEqual([{ itemCode: "A", name: "FLANGE A", qty: 170, remarks: "Needed by 2026-12-18; order by 2026-12-11 (first drum ready by 2026-12-20)" }]);
    expect(p.update).toEqual([{ reqNo: 500, qty: 41, was: 30, remarks: "Needed by 2026-12-18; order by 2026-12-11 (first drum ready by 2026-12-20)" }]);
    expect(p.withdraw.map((w) => w.reqNo).sort()).toEqual([501, 503, 504]);
  });
});

const check = (o: Partial<CheckRow>): CheckRow => ({ plant: "kgp", day: "2026-12-08", month: "2026-12", flange: "SP0700134", flangeName: "43×2.25 C13", drums: 0, drumCodes: "", flangesIssued: 0, perDrum: 2, byFlanges: 0, withoutEntry: 0, status: "Matched", ...o });

describe("weekly consolidated mail of wrong drum entries", () => {
  it("lists other-plant entries, flanges not issued and wrong BOM drums of the week, and nothing matched", () => {
    const rows = [
      check({ plant: "dhulagori", day: "2026-12-08", drums: 30, drumCodes: "MD0100085", withoutEntry: -30, status: "Entered at the other plant" }),
      check({ plant: "kgp", day: "2026-12-08", flangesIssued: 60, byFlanges: 30, withoutEntry: 30, status: "Entered at the other plant" }),
      check({ plant: "kgp", day: "2026-12-09", flange: "SP0700110", flangeName: "60×3 C27", drums: 20, drumCodes: "MD0100080", flangesIssued: 20, byFlanges: 10, withoutEntry: -10, status: "Flanges not issued" }),
      check({ day: "2026-12-10", drums: 10, flangesIssued: 20, byFlanges: 10, status: "Matched" }),
      check({ day: "2026-11-20", withoutEntry: 4, status: "Production entry missing" }), // before the week
    ];
    const unmapped: Unmapped[] = [
      { plant: "dhulagori", code: "MD0100047", name: "DRUM - 70 X 35 X 36 X 3", drums: 20, first: "2026-06-01", last: "2026-12-09", suggested: null, suggestedName: null, explained: 0 },
      { plant: "dhulagori", code: "MD0100156", name: "DRUM - 43 X 16 X 32 X 2.25", drums: 210, first: "2026-12-05", last: "2026-12-12", suggested: "SP0700134", suggestedName: "43×2.25 C13", explained: 210 },
    ];
    const m = flagMail(rows, unmapped, "2026-12-07", "2026-12-13");
    expect(m.subject).toBe("Drum production entries to check – 7-Dec-26 to 13-Dec-26");
    expect(m.count).toBe(4);
    expect(m.body).toContain("- 8-Dec-26 · 43×2.25 C13 · 30 drums entered at Poly Park (MD0100085); their flanges were issued at Kharagpur");
    expect(m.body).toContain("- 9-Dec-26 · Kharagpur · 60×3 C27 · 20 drums entered (MD0100080), 20 flanges issued at 2 per drum = 10 drums short of flanges");
    expect(m.body).toContain("MD0100047 DRUM - 70 X 35 X 36 X 3 · 20 drums entered this year · no flange found in the ERP issues");
    expect(m.body).toContain("ERP flange issues point to 43×2.25 C13");
    expect(m.body).not.toContain("20-Nov-26");
    expect(m.body.startsWith("Dear Sir, Dear Sambhu,")).toBe(true);
  });
});
