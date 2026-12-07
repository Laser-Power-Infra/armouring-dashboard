import { describe, expect, it } from "vitest";
import { matchOrders, OrderCopy, sameParty, type OrderForMatch } from "../../lib/mail/match.ts";

const orders: OrderForMatch[] = [
  { prodOrder: "P726Y-00267", party: "ABC POWER LIMITED", cable: "1.1KV 4C X 300 XLPE ARM", sizeSqmm: 300, cores: 4, contractNos: ["CON/2026/118"] },
  { prodOrder: "P726Y-00268", party: "ABC POWER LIMITED", cable: "1.1KV 3.5C X 185 XLPE ARM", sizeSqmm: 185, cores: 3.5, contractNos: ["CON/2026/119"] },
  { prodOrder: "P726Y-00300", party: "XYZ Infra Pvt Ltd", cable: "1.1KV 4C X 300 PVC", sizeSqmm: 300, cores: 4, contractNos: [] },
];
type Item = Partial<OrderCopy["items"][number]>;
const copy = ({ items = [], ...c }: Partial<Omit<OrderCopy, "items">> & { items?: Item[] }): OrderCopy =>
  OrderCopy.parse({ isOrderCopy: true, poNo: null, contractNo: null, poDate: null, party: null, note: null, ...c, items: items.map((i) => ({ description: null, sizeSqmm: null, cores: null, qtyKm: null, ...i })) });

describe("matchOrders", () => {
  it("matches firmly on the contract no., however it is written", () => {
    expect(matchOrders(copy({ contractNo: "con 2026-118", party: "ABC Power" }), orders)).toEqual([{ prodOrder: "P726Y-00267", matchedOn: "contract", key: "con 2026-118" }]);
  });
  it("takes a PO no. that is the contract no. in SFG", () => {
    expect(matchOrders(copy({ poNo: "CON/2026/119" }), orders).map((m) => m.prodOrder)).toEqual(["P726Y-00268"]);
  });
  it("falls back to party + size, marked weaker", () => {
    const m = matchOrders(copy({ party: "M/s XYZ INFRA PRIVATE LIMITED", items: [{ sizeSqmm: 300, cores: 4 }] }), orders);
    expect(m).toEqual([{ prodOrder: "P726Y-00300", matchedOn: "party_size", key: "M/s XYZ INFRA PRIVATE LIMITED · 4C x 300 sq mm" }]);
  });
  it("adds no weak match when a firm one exists", () => {
    expect(matchOrders(copy({ contractNo: "CON/2026/118", party: "ABC Power", items: [{ sizeSqmm: 185, cores: 3.5 }] }), orders).map((m) => m.matchedOn)).toEqual(["contract"]);
  });
  it("matches nothing on a short number, another party or another size", () => {
    expect(matchOrders(copy({ poNo: "118" }), orders)).toEqual([]);
    expect(matchOrders(copy({ party: "Other Company", items: [{ sizeSqmm: 300, cores: 4 }] }), orders)).toEqual([]);
    expect(matchOrders(copy({ party: "ABC Power", items: [{ sizeSqmm: 95, cores: 4 }] }), orders)).toEqual([]);
  });
});

describe("sameParty", () => {
  it("ignores M/s, Ltd, Pvt and punctuation", () => {
    expect(sameParty("M/s ABC Power Ltd.", "ABC POWER LIMITED")).toBe(true);
    expect(sameParty("ABC Power", "ABD Power")).toBe(false);
    expect(sameParty("Ltd", "ABC Ltd")).toBe(false);
  });
});

describe("PO no. from the ERP (phase 1c)", () => {
  it("a PO no. that is the party ref. of the order's contract is a firm match, ignoring the ERP's note after it", () => {
    const withPo: OrderForMatch[] = [{ ...orders[2], poNos: ["620003061 (WBSEDCL - RDSS - PKG-12)"] }];
    expect(matchOrders(copy({ poNo: "620003061" }), withPo)).toEqual([{ prodOrder: "P726Y-00300", matchedOn: "contract", key: "620003061" }]);
  });
});
