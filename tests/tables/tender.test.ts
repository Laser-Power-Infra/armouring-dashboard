import { describe, expect, it } from "vitest";
import { TABLES, withColumns } from "../../lib/tables/defs.ts";
import { keyOf, TENDER_TABLES } from "../../lib/tables/defs-tender.ts";
import { TENDER_PAGES, TENDER_STAGES, tenderSide } from "../../lib/tender/pages.ts";
import { cleanSummary } from "../../lib/tender/page-summary.ts";
import { rolesWith } from "../../lib/access/roles.ts";
import { mayRead, sheetRows } from "../../lib/tables/handlers.ts";

const ASSET = [...new Set([...rolesWith("view.asset"), ...rolesWith("view.all")])];

describe("enquiry → quotation desk (laser-tender merge)", () => {
  it("turns a sheet header into a column key", () => {
    expect(keyOf("PROPOSE ERP ITEM NAME @ CODE")).toBe("proposeErpItemNameCode");
    expect(keyOf("Drum/km (Claude - input)")).toBe("drumKmClaudeInput");
    expect(keyOf("1st EXW/km (Claude)")).toBe("1stExwKmClaude");
  });

  it("has a registered table for every page, and a page for every table", () => {
    for (const p of TENDER_PAGES) expect(TABLES).toHaveProperty(p.table);
    // tq-price-move lives in defs-price-move.ts (its own page, app/quotation/price-move); tq-enquiries-new in defs-enquiry-write.ts (app/enquiry/new)
    expect(new Set(TENDER_PAGES.map((p) => p.table))).toEqual(new Set([...Object.keys(TENDER_TABLES), "tq-price-move", "tq-enquiries-new"].filter((t) => t !== "tq-page-status")));
  });

  it("keeps every table to signed-in readers (Asset: fewer), with its column keys unique", () => {
    for (const d of Object.values(TENDER_TABLES)) {
      expect(d.name.startsWith("tq-car") ? ASSET : d.name === "tq-page-status" ? ["admin"] : []).toEqual(d.roles);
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
      expect(p.roles).toEqual(ASSET);
      expect((TABLES[p.table as keyof typeof TABLES] as { roles?: readonly string[] }).roles).toEqual(ASSET);
    }
    expect(ASSET).toEqual(["admin", "asset", "director"]);
    expect(tenderSide("asset", "viewer")).toEqual([]);
    expect(tenderSide("asset", "admin").length).toBe(8);
    expect(tenderSide("asset", "asset").length).toBe(8);
  });

  it("keeps an asset user to the Asset tables (laser-tender proxy.ts)", async () => {
    const asset = async () => "asset";
    expect(await mayRead(TENDER_TABLES["tq-cars"], asset)).toBe(true);
    expect(await mayRead(TENDER_TABLES["tq-car-vendor"], asset)).toBe(true);
    expect(await mayRead(TENDER_TABLES["tq-enquiries"], asset)).toBe(false);
    expect(await mayRead(TENDER_TABLES["tq-enquiries"], async () => "viewer")).toBe(true);
  });

  it("sales contract: dates as days, basic value in crore, the short-close rule and the stats tiles", () => {
    const d = TENDER_TABLES["tq-sales-contract"];
    const kind = (k: string) => d.columns.find((c) => c.key === k)?.kind;
    expect(["contractDate", "partyOrderDate", "deliveryDate"].map(kind)).toEqual(["day", "day", "day"]);
    expect(kind("basicValue")).toBe("number");
    const sql = d.source({ machine: "FLOW", since: new Date() }).sql;
    expect(sql).toContain("'TO BE SHORT CLOSED'");
    expect(sql).toContain("< 0.02 *");
    expect(d.stats?.map((s) => s.label)).toEqual(["Total Records", "With Rate", "With Balance Qty"]);
  });

  it("exports the shown columns with their labels; numbers stay numbers, yes/no in the column's words", () => {
    const cols = [
      { key: "id", label: "id", kind: "text" as const, hidden: true },
      { key: "name", label: "Name", kind: "text" as const },
      { key: "qty", label: "Qty", kind: "number" as const },
      { key: "ok", label: "OK", kind: "bool" as const, words: ["Done", "Open"] as const },
    ];
    expect(sheetRows(cols, [{ id: "1", name: "=A1", qty: 2.5, ok: false }, { id: "2", name: null, qty: null, ok: true }])).toEqual([
      ["Name", "Qty", "OK"],
      ["=A1", 2.5, "Open"],
      ["", "", "Done"],
    ]);
  });

  it("adds the columns a definition finds when served (car tabs: headers the sheet added later)", async () => {
    const base = TENDER_TABLES["tq-car-allotment"];
    const def = { ...base, columnsFor: async () => [...base.columns, { key: "newCol", label: "NEW COL", kind: "text" as const }] };
    expect((await withColumns(def)).columns.map((c) => c.key)).toEqual([...base.columns.map((c) => c.key), "newCol"]);
    expect(await withColumns(TENDER_TABLES["tq-enquiries"])).toBe(TENDER_TABLES["tq-enquiries"]);
    expect(typeof base.columnsFor).toBe("function");
  });
});

describe("page summaries (laser-tender lib/pageSummary.ts)", () => {
  it("collapses whitespace, refuses an empty text, more than 40 words or an unknown page", () => {
    expect(cleanSummary("/enquiry/items", "  Item  wise\n view ")).toBe("Item wise view");
    expect(() => cleanSummary("/enquiry/items", "  \n ")).toThrow("without a summary");
    expect(() => cleanSummary("/enquiry/items", Array(41).fill("w").join(" "))).toThrow("40 words or fewer (this one has 41)");
    expect(cleanSummary("/enquiry/items", Array(40).fill("w").join(" "))).toHaveLength(79);
    expect(() => cleanSummary("/reports", "x")).toThrow("Unknown page");
  });
});
