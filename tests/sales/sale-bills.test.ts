import { describe, expect, it } from "vitest";
import { billDay, parseSaleBills } from "../../lib/sales/sale-bills.ts";

const HEAD = ["FY", "SALE_BILL_NUMBER", "SALE_BILL_DATE", "ACC_CODE", "ACC_NAME", "ITEM_CODE", "ITEM_NAME", "ITEM_SCH", "UM", "INVOICE_QTY", "RATE", "INVOICE_AMT", "MATERIAL_AMT", "CONTRACT_VRNO", "PARTYREFNO", "PARTYREFDATE", "TRPT_CODE", "TRANSPORTER", "LRNO", "LRDATE", "TRUCKNO", "FROM_PLACE", "FROM_PLACE_NAME", "TO_PLACE", "TO_PLACE_NAME", "FREIGHT_ORDER_VRNO", "UNIT_FREIGHT_RATE", "FREIGHT_BASIS"];
const ROW = ["26-27", "LP26Y-04241", "06-dec-2026", "NLA01", "X", "FA2900016", "COVERED CONDUCTOR", "FA29", "KM", "15.213", "356830", "6405577", "", "S426Y-00218", "BA26Y-00019", "27-oct-2026", "TPR01", "PRAKASH PARIVAHAN", "992", "06-dec-2026", "WB15P5344", "DHU", "DHULAGARH", "NALB", "Nalbari", "FO26D-00039", "1200", "CARRIAGE PAID TO(INC)"];

describe("sale bill sheet", () => {
  it("reads an invoice line with its FO and dispatch", () => {
    expect(parseSaleBills([HEAD, ROW])).toEqual([{
      billNo: "LP26Y-04241", billDate: new Date("2026-12-06"), contractNo: "S426Y-00218", itemCode: "FA2900016", itemName: "COVERED CONDUCTOR", um: "KM", qty: 15.213, amount: 6405577,
      poNo: "BA26Y-00019", foNo: "FO26D-00039", transporter: "PRAKASH PARIVAHAN", lrNo: "992", lrDate: new Date("2026-12-06"), truckNo: "WB15P5344", toPlace: "Nalbari", freightRate: 1200, freightBasis: "CARRIAGE PAID TO(INC)",
    }]);
  });
  it("finds columns by name when they move", () => {
    const head = [...HEAD].reverse(), row = [...ROW].reverse();
    expect(parseSaleBills([head, row])[0].foNo).toBe("FO26D-00039");
  });
  it("leaves out lines with no contract", () => expect(parseSaleBills([HEAD, ROW.map((v, i) => (i === 13 ? "" : v))])).toEqual([]));
  it("dates", () => {
    expect(billDay("06-DEC-26")).toEqual(new Date("2026-12-06"));
    expect(billDay(46362)).toEqual(new Date("2026-12-06"));
    expect(billDay("")).toBeNull();
  });
});
