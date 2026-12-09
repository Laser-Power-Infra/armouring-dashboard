import { describe, expect, it, vi } from "vitest";
import { sfgDef } from "../../lib/tables/sfg";

const client = (cols: { column: string; numeric: boolean }[]) => ({ $queryRaw: vi.fn(async () => cols) as never });

describe("sfgDef", () => {
  it("is asked of the catalogue with the name bound, and builds the definition from what is found", async () => {
    const c = client([{ column: "ITEM_CODE", numeric: false }, { column: "BAL QTY", numeric: true }, { column: 'x" FROM users --', numeric: false }]);
    const def = (await sfgDef("sfg.oracle_rm_stock", c))!;
    const asked = (c.$queryRaw as unknown as { mock: { calls: [{ sql: string; values: unknown[] }][] } }).mock.calls[0][0];
    expect(asked.values).toEqual(["oracle_rm_stock"]);
    expect(def.columns).toEqual([
      { key: "ITEM_CODE", label: "ITEM_CODE", kind: "text", search: true },
      { key: "BAL QTY", label: "BAL QTY", kind: "number", format: "plain" },
    ]);
    const source = def.source({ machine: "KGP", since: new Date(0), key: "" }).sql;
    expect(source).toBe('(SELECT ctid AS "__row", "ITEM_CODE", "BAL QTY"::float8 AS "BAL QTY" FROM sfg."oracle_rm_stock") t');
  });
  it.each(["users", "sfg._sources", "sfg.nope"])("%s is no SFG table", async (name) => {
    expect(await sfgDef(name, client([]))).toBeNull();
  });
  it("a quote in a table name cannot close the identifier", async () => {
    const def = await sfgDef('sfg.a" x', client([{ column: "c", numeric: false }]));
    expect(def!.source({ machine: "KGP", since: new Date(0), key: "" }).sql).toContain('FROM sfg."a"" x")');
  });
});
