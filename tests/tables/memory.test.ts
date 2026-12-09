import { describe, expect, it, vi } from "vitest";
import type { RowsTableDef } from "../../lib/tables/defs";
import { memoryFacet, memoryPage } from "../../lib/tables/memory";
import { defaultParams, type TableParams } from "../../lib/tables/params";
import { fetchFacet, fetchRows } from "../../lib/tables/query";
import { FACET_PAGE, type Row } from "../../lib/tables/shared";

const rows: Row[] = [
  { order: "P1", party: "Tata", km: 5, ok: true, day: "2026-12-01", secret: "x" },
  { order: "P2", party: "acme", km: 12, ok: false, day: "2026-12-05", secret: "x" },
  { order: "P3", party: null, km: null, ok: null, day: null, secret: "x" },
  { order: "P4", party: "Tata Steel", km: 8, ok: true, day: "2026-12-09", secret: "x" },
  { order: "P5", party: "", km: 1, ok: false, day: "2026-11-30", secret: "x" },
];

const def: RowsTableDef = {
  name: "test",
  title: "Test",
  rows: async () => rows,
  columns: [
    { key: "order", label: "Order", kind: "text", search: true },
    { key: "party", label: "Party", kind: "text", search: true },
    { key: "km", label: "km", kind: "number" },
    { key: "ok", label: "OK", kind: "bool" },
    { key: "day", label: "Day", kind: "day" },
  ],
  defaultSort: null,
  defaultSize: 10,
};
const p = (over: Partial<TableParams> = {}): TableParams => ({ ...defaultParams(def, "KGP"), ...over });
const orders = (over: Partial<TableParams> = {}) => memoryPage(def, rows, p(over)).rows.map((r) => r.order);

describe("memoryPage", () => {
  it("no params: every row in source order, only the defined columns", () => {
    const page = memoryPage(def, rows, p());
    expect(page.total).toBe(5);
    expect(page.rows.map((r) => r.order)).toEqual(["P1", "P2", "P3", "P4", "P5"]);
    expect(page.rows[0]).not.toHaveProperty("secret");
  });
  it("pages", () => {
    expect(memoryPage(def, rows, p({ size: 5, page: 2 }))).toEqual({ rows: [], total: 5 });
    expect(orders({ size: 5 })).toHaveLength(5);
  });
  it("sorts numbers both ways with blanks last, ties stable", () => {
    expect(orders({ sort: "km", dir: "asc" })).toEqual(["P5", "P1", "P4", "P2", "P3"]);
    expect(orders({ sort: "km", dir: "desc" })).toEqual(["P2", "P4", "P1", "P5", "P3"]);
    expect(orders({ sort: "party", dir: "asc" })).toEqual(["P1", "P4", "P2", "P3", "P5"]);
  });
  it("uses defaultSort when the reader chose none", () => {
    expect(memoryPage({ ...def, defaultSort: { key: "day", dir: "desc" } }, rows, p()).rows.map((r) => r.order)).toEqual(["P4", "P2", "P1", "P5", "P3"]);
  });
  it("search covers the search columns, case-insensitive", () => {
    expect(orders({ q: "TATA" })).toEqual(["P1", "P4"]);
    expect(orders({ q: "12" })).toEqual([]); // km is not a search column
  });
  it("value filters, with blank meaning null or empty", () => {
    expect(orders({ filters: { party: ["acme", ""] } })).toEqual(["P2", "P3", "P5"]);
    expect(orders({ filters: { ok: ["true"] } })).toEqual(["P1", "P4"]);
    expect(orders({ filters: { party: [] } })).toHaveLength(5);
  });
  it("contains and ranges; blanks fall outside a range", () => {
    expect(orders({ text: { party: "steel" } })).toEqual(["P4"]);
    expect(orders({ range: { km: { ge: "5", le: "10" } } })).toEqual(["P1", "P4"]);
    expect(orders({ range: { day: { ge: "2026-12-01" } } })).toEqual(["P1", "P2", "P4"]);
    expect(orders({ range: { day: { le: "2026-12-01" } } })).toEqual(["P1", "P5"]);
  });
  it("an unknown column throws, as the SQL builder does", () => {
    expect(() => orders({ sort: "secret" })).toThrow();
    expect(() => orders({ filters: { km: ["1"] } })).toThrow();
  });
});

describe("memoryFacet", () => {
  it("blank first, then most rows first, counted without the column's own filter", () => {
    const f = memoryFacet(def, rows, "ok", p({ filters: { ok: ["true"] }, q: "" }), "", 0);
    expect(f).toEqual({ options: [{ value: "", count: 1 }, { value: "false", count: 2 }, { value: "true", count: 2 }], hasMore: false });
  });
  it("other filters and the search narrow the counts", () => {
    expect(memoryFacet(def, rows, "party", p({ filters: { ok: ["true"] } }), "", 0).options).toEqual([
      { value: "", count: 0 },
      { value: "Tata", count: 1 },
      { value: "Tata Steel", count: 1 },
    ]);
  });
  it("the value search drops blank and matches contains", () => {
    expect(memoryFacet(def, rows, "party", p(), "steel", 0).options).toEqual([{ value: "Tata Steel", count: 1 }]);
  });
  it("pages the values", () => {
    const many: Row[] = Array.from({ length: FACET_PAGE + 3 }, (_, i) => ({ order: `P${i}`, party: `Party ${String(i).padStart(3, "0")}` }));
    const first = memoryFacet(def, many, "party", p(), "", 0);
    expect(first.options).toHaveLength(FACET_PAGE + 1);
    expect(first.hasMore).toBe(true);
    const next = memoryFacet(def, many, "party", p(), "", FACET_PAGE);
    expect(next).toEqual({ options: many.slice(FACET_PAGE).map((r) => ({ value: r.party, count: 1 })), hasMore: false });
  });
  it("a number column has no value list", () => {
    expect(() => memoryFacet(def, rows, "km", p(), "", 0)).toThrow();
  });
});

describe("fetchRows / fetchFacet on a computed table", () => {
  it("call the rows function with the scope and never touch SQL", async () => {
    const since = new Date("2026-12-01T00:00:00Z");
    const env = { client: { $queryRaw: vi.fn() }, since };
    const spy = vi.fn(async () => rows);
    const d = { ...def, rows: spy };
    expect((await fetchRows(d, p({ size: 5 }), env)).total).toBe(5);
    expect((await fetchFacet(d, "party", p(), "", 0, env)).options[0]).toEqual({ value: "", count: 2 });
    expect(spy).toHaveBeenCalledWith({ machine: "KGP", since, key: "" });
    expect(env.client.$queryRaw).not.toHaveBeenCalled();
  });
});

describe("scope key and column extras", () => {
  it("the key reaches the rows function", async () => {
    const spy = vi.fn(async () => rows);
    await fetchRows({ ...def, rows: spy }, { ...p(), key: "P7-1" }, { client: { $queryRaw: vi.fn() }, since: new Date(0) });
    expect(spy).toHaveBeenCalledWith({ machine: "KGP", since: new Date(0), key: "P7-1" });
  });
  it("the key is bound in an SQL source, never written into it", async () => {
    const { Prisma } = await import("../../lib/generated/prisma/client");
    const $queryRaw = vi.fn(async (q: { sql: string; values: unknown[] }) => (q.sql.includes("count(*)") ? [{ n: 0 }] : []));
    const sqlDef = { ...def, rows: undefined, source: ({ key }: { key?: string }) => Prisma.sql`(SELECT * FROM x WHERE o = ${key}) t`, defaultOrder: Prisma.sql`"order" ASC`, tiebreak: Prisma.sql`"order" ASC` };
    delete (sqlDef as { rows?: unknown }).rows;
    await fetchRows(sqlDef as never, { ...p(), key: "x'; DROP" }, { client: { $queryRaw } as never, since: new Date(0) });
    const q = $queryRaw.mock.calls[0][0];
    expect(q.sql).not.toContain("DROP");
    expect(q.values).toContain("x'; DROP");
  });
  it("clientColumns passes links, tones and hidden to the browser", async () => {
    const { clientColumns } = await import("../../lib/tables/defs");
    const cols = clientColumns({ ...def, columns: [{ key: "order", label: "Order", kind: "text", href: "/factory/orders", hrefKey: "id", tones: { Late: "critical" } }, { key: "id", label: "Id", kind: "text", hidden: true }] });
    expect(cols[0]).toMatchObject({ href: "/factory/orders", hrefKey: "id", tones: { Late: "critical" } });
    expect(cols[1].hidden).toBe(true);
  });
});
