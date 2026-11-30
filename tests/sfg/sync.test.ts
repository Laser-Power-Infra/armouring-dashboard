import { describe, expect, it } from "vitest";
import { columnTypes, tablesOf } from "../../lib/sfg/sync.ts";

describe("tablesOf", () => {
  it("names an Oracle file by its query", () => {
    expect(tablesOf("oracle_817039f9.json", { query_name: "STK_MOVEMENT_FY", rows: [{ A: 1 }] })).toEqual([{ name: "oracle_stk_movement_fy", rows: [{ A: 1 }] }]);
  });
  it("takes the one row list of a file, ignoring plain-value lists beside it", () => {
    expect(tablesOf("bal-di-ag-ic-inputs.json", { hods: ["A"], rows: [{ x: { y: 1 } }], status: "ok" })).toEqual([{ name: "bal_di_ag_ic_inputs", rows: [{ x: '{"y":1}' }] }]);
  });
  it("splits a file with several row lists and turns maps into rows", () => {
    const t = tablesOf("ppt_data.json", { sale: [{ q: 1 }], items: { I1: { n: "a" } }, fys: ["2025"] });
    expect(t).toEqual([
      { name: "ppt_data_sale", rows: [{ q: 1 }] },
      { name: "ppt_data_items", rows: [{ _key: "I1", n: "a" }] },
    ]);
  });
  it("flattens a map of lists", () => {
    expect(tablesOf("load-splits.json", { count: 1, splits: { L1: [{ qty: 2 }, { qty: 3 }] } })[0].rows).toEqual([
      { _key: "L1", qty: 2 },
      { _key: "L1", qty: 3 },
    ]);
  });
  it("keeps an emptied list as an empty table, and a plain-value list as a table", () => {
    expect(tablesOf("request-prod-order.json", { rows: [], status: "ok" })).toEqual([{ name: "request_prod_order", rows: [] }]);
    expect(tablesOf("resp-person-master.json", { persons: ["A", "B"] })).toEqual([{ name: "resp_person_master", rows: [{ value: "A" }, { value: "B" }] }]);
  });
  it("finds no table in a status file", () => {
    expect(tablesOf("app-build.json", { build: "1" })).toEqual([]);
  });
});

describe("columnTypes", () => {
  it("is numeric only while every value present is a number", () => {
    expect([...columnTypes([{ a: 1, b: 1, c: null }, { a: "x", b: null, c: null }])]).toEqual([
      ["a", "text"],
      ["b", "numeric"],
      ["c", "numeric"],
    ]);
  });
});
