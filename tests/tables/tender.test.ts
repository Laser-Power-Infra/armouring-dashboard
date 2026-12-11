import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/tables/defs.ts";
import { keyOf, TENDER_TABLES } from "../../lib/tables/defs-tender.ts";
import { TENDER_PAGES, TENDER_STAGES, tenderSide } from "../../lib/tender/pages.ts";
import { rolesWith } from "../../lib/access/roles.ts";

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

  it("keeps every table to signed-in readers (Asset: fewer), with its column keys unique", () => {
    for (const d of Object.values(TENDER_TABLES)) {
      expect(d.name.startsWith("tq-car") ? rolesWith("view.all") : []).toEqual(d.roles);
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

describe("contract, logistics and asset desks (laser-tender merge, part 2)", () => {
  it("has one page per stage and slug, and every stage has a first page", () => {
    expect(new Set(TENDER_PAGES.map((p) => `${p.stage}/${p.slug}`)).size).toBe(TENDER_PAGES.length);
    for (const st of TENDER_STAGES) expect(TENDER_PAGES.some((p) => p.stage === st)).toBe(true);
  });
  it("keeps the Asset pages to the roles that may view everything, on the page and in /api/tables", () => {
    for (const p of TENDER_PAGES.filter((x) => x.stage === "asset")) {
      expect(p.roles).toEqual(rolesWith("view.all"));
      expect((TABLES[p.table as keyof typeof TABLES] as { roles?: readonly string[] }).roles).toEqual(rolesWith("view.all"));
    }
    expect(tenderSide("asset", "viewer")).toEqual([]);
    expect(tenderSide("asset", "admin").length).toBe(8);
  });
});
