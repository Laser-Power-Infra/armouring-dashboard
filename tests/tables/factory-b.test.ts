import { describe, expect, it } from "vitest";
import { callRows, curingRows, FACTORY_B_BUILD, FACTORY_B_TABLES, istText, notLinkedRows } from "../../lib/tables/defs-factory-b";

describe("factory-b tables", () => {
  it("are named by their key, sort on a column of their own, and each read a build group", () => {
    for (const [name, def] of Object.entries(FACTORY_B_TABLES)) {
      expect(def.name).toBe(name);
      if (def.defaultSort) expect(def.columns.map((c) => c.key)).toContain(def.defaultSort.key);
    }
    expect(Object.keys(FACTORY_B_BUILD).length).toBeGreaterThan(0);
  });

  it("give an unknown plant no rows", async () => {
    expect(await FACTORY_B_TABLES["factory-orders"].rows({ machine: "XYZ", since: new Date(), key: "" })).toEqual([]);
  });

  it("writes IST times that sort as text", () => {
    expect(istText(new Date("2026-12-07T08:35:00Z"))).toBe("2026-12-07 14:05");
    expect(istText(null)).toBeNull();
  });

  it("shapes curing drums", () => {
    const base = { drumNo: "D1", line: null, prodOrders: ["P1", "P2"], unloadDate: null, cycleNo: 3, plannedHrs: 8, actualHrs: 6, status: "AWAITING_TEST", result: null, hotSetPct: null, permanentSetPct: null, testedAt: null };
    const [row] = curingRows([{ ...base, curingStartAt: new Date("2026-12-07T02:30:00Z"), curingEndAt: null, timeCheck: "UNDER_CURED" }]);
    expect(row).toMatchObject({ drumNo: "D1", line: "", orders: "P1, P2", cycle: 3, curing: "2026-12-07 08:00 → running", hours: "6 / 8", timeCheck: "Under-cured", hotSet: null, testedAt: null });
    const [none] = curingRows([{ ...base, curingStartAt: null, curingEndAt: null, timeCheck: null, plannedHrs: null, actualHrs: null }]);
    expect(none).toMatchObject({ curing: null, hours: null, timeCheck: null });
  });

  it("lists what did not link, each with the page to link it on", () => {
    const rows = notLinkedRows({
      lines: [{ id: 1, itemText: "Steel strip", receipt: { id: 7, party: "Tata", docNo: "INV-1" } }],
      bobbins: [{ id: 2, bobbinNo: "B9", coil: { id: 4, coilNo: "C4" } }],
      drums: [{ id: 3, drumCode: "XD", receipt: { id: 8, party: "Unit 2", docNo: "CH-2" } }],
    });
    expect(rows).toEqual([
      { kind: "No ERP item", entry: "Steel strip", path: "/factory/material/7", from: "Tata, INV-1" },
      { kind: "Not in the Bobbin Log", entry: "Bobbin B9", path: "/factory/steel/4", from: "coil C4" },
      { kind: "Unknown drum code", entry: "Drum XD", path: "/factory/material/8", from: "Unit 2, CH-2" },
    ]);
  });

  it("puts offers and inspection requests in one list of calls", () => {
    const rows = callRows(
      [{ offerNo: "O1", offerDate: new Date("2026-12-01T00:00:00Z"), proposeDate: new Date("2026-12-05T00:00:00Z"), qtyOffered: 2, qtyInspected: 1, qtyBalance: 1 }],
      [{ mcNo: "M1", requestedAt: null, proposeDate: new Date("2026-12-09T00:00:00Z"), qty: 3 }],
    );
    expect(rows).toEqual([
      { kind: "Offer", no: "O1", date: "2026-12-01", call: "2026-12-05", qty: 2, done: 1, left: 1 },
      { kind: "Request", no: "M1", date: null, call: "2026-12-09", qty: 3, done: null, left: null },
    ]);
  });
});
