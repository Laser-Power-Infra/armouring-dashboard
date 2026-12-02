import { describe, expect, it } from "vitest";
import { joinOrders, notPlannedRows } from "../../lib/cards/v5/lists.ts";
import { feedFromText } from "../../lib/cards/v5/model.ts";
import { r2FromFile, r2FromJson, r2ToJson } from "../../lib/cards/v5/rules.ts";

describe("8 cards (guides v1)", () => {
  it("joins orders: first in full, the rest by last 3 digits, runs of 3+ as a range", () => {
    expect(joinOrders(["P726Y-00251", "P726Y-00247", "P726Y-00250", "P726Y-00271", ...[282, 283, 284, 285].map((n) => `P726Y-00${n}`)])).toBe("P726Y-00247, 250, 251, 271, 282–285");
    expect(joinOrders(["P726Y-00265", "P726Y-00266"])).toBe("P726Y-00265, 266");
  });

  it("gives the MD's reason code first, groups by customer + lot + code, and keeps finished orders only when R2 lists them", () => {
    const r2 = r2FromFile();
    const base = { customer: "Adani", lot: "PL-004", cable: "" };
    const rows = notPlannedRows(
      [
        { ...base, prodOrder: "P726Y-00265", kind: "complete" },
        { ...base, prodOrder: "P726Y-00266", kind: "complete" },
        { ...base, prodOrder: "P726Y-00999", kind: "complete" },
        { customer: "T&T", lot: "PL-004", cable: "", prodOrder: "P726Y-00192", kind: "mismatch", crQty: 1.4, sfgQty: 0 },
      ],
      r2,
    );
    expect(rows).toEqual([
      { customer: "Adani", orders: "P726Y-00265, 266", lot: "PL-004", reasonCode: "COMPLETE_MD", crQty: null, sfgQty: null },
      { customer: "T&T", orders: "P726Y-00192", lot: "PL-004", reasonCode: "BALANCE_MISMATCH", crQty: 1.4, sfgQty: 0 },
    ]);
  });

  it("prints a feed's from · date · stock cell as the template does", () => {
    expect(feedFromText({ item: "Aluminium wire", source: "MACHINE", fromMachine: "WD14", firstDay: "2026-11-27", lastDay: "2026-11-27" }, "2026-11-27")).toBe("WD14 · same day");
    expect(feedFromText({ item: "conductor", source: "MACHINE", fromMachine: "MS-14", firstDay: "2026-11-27", lastDay: "2026-11-29" }, "2026-11-30")).toBe("MS-14 · 27 Nov–29 Nov");
    expect(feedFromText({ item: "HT conductor", source: "STOCK", stockQty: 6, unit: "core km" })).toBe("6.00 core km");
    expect(feedFromText({ item: "FG drum", source: "DRUM_YARD", firstDay: "Assemble D-1", drumName: "43×15×28×2.25", drumMetres: 2500 })).toBe("43×15×28×2.25 · 2,500 m · Assemble D-1");
  });

  it("stores the rules with a card version and reads them back unchanged", () => {
    const r2 = r2FromFile();
    expect(r2FromJson(JSON.parse(JSON.stringify(r2ToJson(r2))))).toEqual(r2);
  });
});
