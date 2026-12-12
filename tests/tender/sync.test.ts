import { describe, expect, it } from "vitest";
import { mergeByDocket, tenderRecords, mapRow, type SsSheet } from "../../lib/tender/sync/smartsheet";
import { rowsToSnapshot } from "../../lib/tender/sync/gsheets";
import { replaceErpTable, runLogisticsSync } from "../../lib/tender/sync/logistics";
import { copySupplyHistory } from "../../lib/tender/sync/supply-history";
import type { Db } from "../../lib/tender/sql";

// A Db that records statements and answers count queries.
const fakeDb = (n = 7) => {
  const sql: string[] = [];
  const db: Db = { query: async (t) => (sql.push(t), { rows: [{ n }] }) };
  return { db, sql };
};

describe("Smartsheet → SmartsheetTender", () => {
  const sheet: SsSheet = {
    columns: [
      { id: 1, title: "Docket No  (Debosmita Nath)" },
      { id: 2, title: "Party Name (Debosmita Nath)" }, // single space: titles match ignoring spaces
      { id: 3, title: "Enquiry from Email id  (Debosmita Nath)" },
    ],
    rows: [
      { id: 10, cells: [{ columnId: 1, value: " D1 " }, { columnId: 2, displayValue: "A" }, { columnId: 3, value: "a@x" }] },
      { id: 11, cells: [{ columnId: 1, value: "D1" }, { columnId: 2, value: "B" }, { columnId: 3, value: "b@x" }] },
      { id: 12, cells: [{ columnId: 2, value: "no docket" }] },
    ],
  };
  it("reads by title and merges a repeated docket as row-by-row upserts would", () => {
    const recs = tenderRecords(sheet);
    expect(recs[0]).toMatchObject({ docketNumber: "D1", partyName: "A", emailId: "a@x", utility: null });
    const merged = mergeByDocket(recs);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ docketNumber: "D1", partyName: "B", emailId: "a@x" }); // e-mail fills empty only
  });
  it("maps enquiry rows to db columns, keeping the original in legacy", () => {
    const m = mapRow("sales_enquiry", { columns: [{ id: 1, title: "Docket No (Debosmita Nath)" }, { id: 9, title: "Unknown" }], rows: [] }, { id: 5, cells: [{ columnId: 1, value: "ENQ-1" }, { columnId: 9, value: "z" }] });
    expect(m.record.docket_no).toBe("ENQ-1");
    expect(m.unmappedTitles).toEqual(["Unknown"]);
    expect(m.legacy).toEqual({ "Docket No (Debosmita Nath)": "ENQ-1", Unknown: "z" });
  });
});

describe("Google Sheets snapshot", () => {
  it("uses the header row, skips blank rows, de-duplicates headers", () => {
    expect(rowsToSnapshot([["x"], ["Rate", "Rate", ""], ["1", "", "9"], ["", ""], ["2", "3"]], 2)).toEqual([
      { row_no: 3, data: { Rate: "1", col_3: "9" } },
      { row_no: 5, data: { Rate: "2", Rate_2: "3" } },
    ]);
  });
});

describe("empty source keeps our rows", () => {
  it("an empty ERP table is refused before any write", async () => {
    const { db, sql } = fakeDb();
    await expect(replaceErpTable(db, "oracle_open_mc", [])).rejects.toThrow(/our copy is kept/);
    expect(sql).toEqual([]);
  });
  it("an empty supply history is refused before any write", async () => {
    const { db, sql } = fakeDb();
    await expect(copySupplyHistory(() => [], db)).rejects.toThrow(/our copy is kept/);
    expect(sql).toEqual([]);
  });
  it("a logistics dry run only counts", async () => {
    const { db, sql } = fakeDb(3);
    const r = await runLogisticsSync(db, {} as never, { dryRun: true, fetchTable: async (t) => (t === "oracle_hr_holiday" ? [] : [{ a: "1" }]) });
    expect(r.failed).toEqual(["oracle_hr_holiday"]);
    expect(r.counts?.oracle_open_mc).toEqual({ current: 3, next: 1 });
    expect(sql.every((s) => s.startsWith("SELECT"))).toBe(true);
  });
});
