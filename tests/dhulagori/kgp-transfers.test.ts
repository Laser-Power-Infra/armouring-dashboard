// Kharagpur HT core sent to Poly Park by transfer challan (ERP STOCK TRANSFER, Puja 12-Dec-26).
import { describe, expect, it } from "vitest";
import { parseTransfers } from "../../lib/dhulagori/kgp-transfers.ts";

const HEAD = ["Voucher No.", "Voucher Date", "Division code", "Party Code", "Party Name", "Item Code", "Item Name", "Transport Code", "Transport Name", "Vehical No", "Lr No", "Lrdate", "From Place", "To Place", "Freight Order", "Qty Issued"];
const row = (v: string, date: unknown, item: string, from: string, to: string, qty: unknown) => [v, date, "U1", "NLA01", "LASER POWER & INFRA LTD.", "X", item, "", "", "", "", "", from, to, "", qty];
const CORE = "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS/CPDL)";

describe("ERP STOCK TRANSFER", () => {
  it("adds up HT core sent Kharagpur → Poly Park per item, with the latest challan", () => {
    const t = parseTransfers([
      HEAD,
      row("L126D08-001", "08-dec-2026", CORE, "KHA", "DHU", 6.2),
      row("L126D10-004", 46366, CORE, "KHA", "DHU", "4.05"),
      row("L126D11-002", "11-dec-2026", CORE, "DHU", "KHA", 3),
      row("L126D11-003", "11-dec-2026", "Aluminium Wire Rod", "KHA", "DHU", 900),
      row("L126D11-009", "11-dec-2026", CORE, "KHA", "DHU", 0),
    ]);
    expect(t).toEqual({ [CORE]: { km: 10.25, rows: 2, last: { voucher: "L126D10-004", date: "2026-12-10" } } });
  });
  it("stops when a column it needs is gone", () => expect(() => parseTransfers([["Voucher No.", "Item Name"]])).toThrow(/column not found: Voucher Date/));
});
