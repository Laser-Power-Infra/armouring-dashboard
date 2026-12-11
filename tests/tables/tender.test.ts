import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/tables/defs.ts";
import { keyOf, TENDER_TABLES } from "../../lib/tables/defs-tender.ts";
import { TENDER_PAGES, tenderSide } from "../../lib/tender/pages.ts";

describe("enquiry → quotation desk (laser-tender merge)", () => {
  it("turns a sheet header into a column key", () => {
    expect(keyOf("PROPOSE ERP ITEM NAME @ CODE")).toBe("proposeErpItemNameCode");
    expect(keyOf("Drum/km (Claude - input)")).toBe("drumKmClaudeInput");
    expect(keyOf("1st EXW/km (Claude)")).toBe("1stExwKmClaude");
  });

  it("has a registered table for every page, and a page for every table", () => {
    for (const p of TENDER_PAGES) expect(TABLES).toHaveProperty(p.table);
    expect(new Set(TENDER_PAGES.map((p) => p.table))).toEqual(new Set(Object.keys(TENDER_TABLES)));
  });

  it("keeps every table signed-in only, with its column keys unique", () => {
    for (const d of Object.values(TENDER_TABLES)) {
      expect(d.roles).toEqual([]);
      expect(new Set(d.columns.map((c) => c.key)).size).toBe(d.columns.length);
    }
  });

  it("lists each stage's pages in its sidebar, other groups nested", () => {
    const side = tenderSide("quotation");
    const all = side.flatMap((s) => (s.children ? s.children : [s])).map((s) => s.path);
    expect(all).toEqual(TENDER_PAGES.filter((p) => p.stage === "quotation").map((p) => `/quotation/${p.slug}`));
    expect(side.find((s) => s.label === "Masters")?.children?.length).toBe(5);
  });
});
