import { describe, expect, it } from "vitest";
import { logRows, OTHER_TABLES, seriesRows, shutdownRows, stripWireRows } from "../../lib/tables/defs-other";

type Any = never;

describe("dg tables", () => {
  it("give Kharagpur no rows", async () => {
    for (const def of Object.values(OTHER_TABLES)) expect(await def.rows({ machine: "KGP", since: new Date(), key: "" })).toEqual([]);
  });

  it("groups machines into series", () => {
    const ms = [
      { series: "EXTRUDER", plant: "P0032" },
      { series: "EXTRUDER", plant: "P0006" },
      { series: "QUADDING", plant: "P0006" },
    ];
    expect(seriesRows(ms)).toEqual([
      { series: "EXTRUDER", machines: 2, plants: "P0006, P0032", status: "Assumed from data" },
      { series: "QUADDING", machines: 1, plants: "P0006", status: "Assumed from data" },
    ]);
  });

  it("lists each machine's shutdowns with its unit", () => {
    const m = { name: "EXTRUDER NO-23", caps: [{ um: "KM", cap: { shutdowns: [{ from: "2026-01-01", to: "2026-01-10", days: 10 }] } }] };
    expect(shutdownRows([m as Any])).toEqual([{ machine: "EXTRUDER NO-23", um: "KM", from: "2026-01-01", to: "2026-01-10", days: 10 }]);
  });

  it("builds the change log newest first, with the IST day", () => {
    const confirms = [{ at: new Date("2026-12-01T20:00:00Z"), by: "md", machine: "G1", confirmed: true, basis: "best", value: 12, um: "KM", figures: { normal: 10 }, note: "seen" }];
    const settings = [{ at: new Date("2026-12-02T05:00:00Z"), by: "md", months: 6, minDays: 20, basis: "median", reason: "r" }];
    const rows = logRows([confirms, settings] as Any, new Map([["G1", "EXTRUDER NO-23"]]));
    expect(rows.map((r) => r.what)).toEqual(["Rule inputs", "EXTRUDER NO-23"]);
    expect(rows[1]).toMatchObject({ day: "2026-12-02", at: "2026-12-01T20:00:00.000Z", reason: "seen" });
    expect(rows[1].change).toBe("MD confirmed: best day: 12.00 km per working day. ERP estimate then: 10.00 km");
    expect(rows[0].change).toBe("Window 6 months, minimum 20 working days, normal = median");
  });

  it("lists armoured items without a count first, leaving out stock orders", () => {
    const orders = [
      { prodOrder: "1", cable: "B", supplyFrom: null },
      { prodOrder: "2", cable: "A", supplyFrom: null },
      { prodOrder: "3", cable: "C", supplyFrom: "old stock" },
    ];
    const profiles = new Map([
      ["1", { pp: { armour: null, armLeftKm: 1 } }],
      ["2", { pp: { armour: null, armLeftKm: 2.5 } }],
      ["3", { pp: { armour: null, armLeftKm: 9 } }],
    ]);
    expect(stripWireRows({ orders, profiles } as Any, { A: 12 })).toEqual([
      { item: "B", armour: "Not in the ERP BOM", orders: 1, leftKm: 1, count: null, machine: "After the count" },
      { item: "A", armour: "Not in the ERP BOM", orders: 1, leftKm: 2.5, count: "12", machine: "No machine takes it" },
    ]);
  });
});
