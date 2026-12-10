import { describe, expect, it } from "vitest";
import { parseTab } from "../../lib/master/sync";
import { MASTER_TABS, type MasterTab } from "../../lib/master/tabs";

const def: MasterTab = { key: "t", tab: "T", stage: "contract", what: "", columns: ["CONT NO", "VRDATE", "ORDER_VAL"] };

describe("master tabs", () => {
  it("maps every CONT EX 2 tab once, with unique keys", () => {
    expect(MASTER_TABS.length).toBe(27);
    expect(new Set(MASTER_TABS.map((t) => t.key)).size).toBe(27);
    expect(MASTER_TABS.every((t) => t.tab.startsWith("CONT EX 2 - ") && t.columns.length > 0)).toBe(true);
  });

  it("keys rows by header, turns serial days into dates, skips blank rows, keeps sheet row numbers", () => {
    const p = parseTab(def, [
      ["CONT NO", "VRDATE", "ORDER_VAL", "", "NEW COL"],
      [" S426Y-00215 ", 46325, 0.91, "x", ""],
      ["", "", ""],
      ["S426Y-00216", "not given", 1.5, "", 7],
    ]);
    expect(p.headers).toEqual(["CONT NO", "VRDATE", "ORDER_VAL", "NEW COL"]);
    expect(p.rows).toEqual([
      { rowNo: 2, data: { "CONT NO": "S426Y-00215", VRDATE: "2026-10-30", ORDER_VAL: 0.91, "NEW COL": null } },
      { rowNo: 4, data: { "CONT NO": "S426Y-00216", VRDATE: "not given", ORDER_VAL: 1.5, "NEW COL": 7 } },
    ]);
  });

  it("refuses a tab that lost a needed column", () => {
    expect(() => parseTab(def, [["CONT NO", "ORDER_VAL"]])).toThrow("missing column VRDATE");
  });
});
