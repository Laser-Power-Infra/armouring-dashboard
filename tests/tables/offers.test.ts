import { describe, expect, it } from "vitest";
import { OFFERS_TABLES, offerRows } from "../../lib/tables/defs-offers";

type Any = never;

const line = {
  contractNo: "C1", slno: 2, item: "Cable A", um: "KM", offerNos: [], offerStatus: "Not offered", mcNos: ["MC9"], toOffer: 3, fromStock: 1, offerNow: 1,
  clientStock: 0, itemStock: 2, noReadyDate: [], prodOrders: [{ prodOrder: "P1", stage: null, kmLeft: 2, readyOn: null, counted: false, why: "late" }],
  partChoice: "auto", partOk: true, pv: null, offerOn: null, qtyOn: 0, dateNote: null, priority: 1, inspection: "required", raisedInApp: 0,
  fullDate: "2026-12-20", readyBy: null, requested: null,
};
const plan = {
  contracts: [{ contractNo: "C1", party: "ACME", owner: "Ravi", poNo: null, value: 2e7, partAllowed: true, verdict: "Raise part offer", offerOn: "2026-12-10", priority: 1, toOffer: 3, fromStock: 1, fromProduction: 0, offer: 1, offerValue: 5e5, short: 2, lines: [line] }],
  entries: [{ id: 7, contractNo: "C1", slno: 2, mcNo: "MC9", qty: 1, offerDate: new Date("2026-12-11T00:00:00Z"), stockFrom: "own", cancelledAt: null, inErp: false, raisedBy: "x", raisedAt: new Date("2026-12-10T04:30:00Z"), note: null }],
  readiness: [
    { contractNo: "C1", slno: 2, party: "ACME", poNo: null, owner: "Ravi", item: "Cable A", um: "KM", offerNo: "O1", offerDate: "2026-12-01", inspectionOn: null, need: 3, balance: 3, available: 1, short: 2, readyBy: null, ready: false, qtyOffered: 3, qtyInspected: 0, done: false },
    { contractNo: "C1", slno: 2, party: "ACME", poNo: null, owner: "Ravi", item: "Cable A", um: "KM", offerNo: "O0", offerDate: "2026-11-01", inspectionOn: "2026-11-05", need: 0, balance: 0, available: 0, short: 0, readyBy: null, ready: true, qtyOffered: 1, qtyInspected: 1, done: true },
  ],
  whatsapp: { Ravi: "919800000000" },
  rules: { callLeadDays: 7, partOfferMinValue: 1e7, mondayToSaturday: true },
};

describe("offers tables", () => {
  const rows = offerRows(plan as Any);

  it("builds one row per contract, line, production order, ERP offer and app entry", () => {
    expect([rows.contracts, rows.lines, rows.prodOrders, rows.readiness, rows.raised].map((r) => r.length)).toEqual([1, 1, 1, 2, 1]);
  });

  it("keeps missing plan dates blank and every column key present", () => {
    expect(rows.contracts[0]).toMatchObject({ priority: "P1 · armouring started", party: "ACME", readyBy: null, value: 200, offerValue: 5, scheme: "Part inspection (≥ ₹1 Cr)", slnos: "2", partPick: "auto" });
    expect(rows.lines[0]).toMatchObject({ id: "C1_2", contract: "C1 / 2", offerOn: null, fullDate: "2026-12-20", partRule: "Order value: part allowed", item: "Cable A (KM)" });
    expect(rows.prodOrders[0]).toMatchObject({ prodOrder: "P1", stage: "Not in plan", counted: "Not counted" });
    for (const [name, def] of Object.entries(OFFERS_TABLES)) {
      const slice = { "offers-contracts": rows.contracts, "offers-lines": rows.lines, "offers-prod-orders": rows.prodOrders, "offers-readiness": rows.readiness, "offers-raised": rows.raised }[name]!;
      for (const c of def.columns) expect(Object.keys(slice[0]), `${name}.${c.key}`).toContain(c.key);
    }
  });

  it("sends WhatsApp only for a pending offer that is short, and no ready date for a done one", () => {
    expect(rows.readiness[0]).toMatchObject({ status: "Not ready by inspection", waTo: "919800000000" });
    expect(String(rows.readiness[0].waLink)).toContain("wa.me");
    expect(rows.readiness[1]).toMatchObject({ status: "Inspection done", waLink: null, available: null, readyBy: null });
  });

  it("reads an app entry's status and keeps raisedAt as an instant", () => {
    expect(rows.raised[0]).toMatchObject({ key: 7, status: "Waiting for ERP", offerDate: "2026-12-11", raisedAt: "2026-12-10T04:30:00.000Z" });
  });

  it("gives an unknown plant no rows", async () => {
    expect(await OFFERS_TABLES["offers-lines"].rows({ machine: "NOPE", since: new Date(), key: "" })).toEqual([]);
  });
});
