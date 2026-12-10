import { describe, expect, it } from "vitest";
import { flowNotConnected, notConnectedText, ORDER_CHAIN_PAGES, plantNotConnected } from "../lib/not-connected.ts";

describe("not connected (Puja 10-Dec-26: a message instead of 0)", () => {
  it("names the plant and source for a plant with no sources", () => {
    expect(plantNotConnected("dhulagori", "ERP / SFG order chain")).toBe("Data source connected nahi hai (Dhulagori – ERP / SFG order chain)");
    expect(plantNotConnected("kgp", "ERP / SFG order chain")).toBeNull();
  });
  it("keeps the in-app entry pages out of the order-chain list", () => {
    for (const p of ["/material", "/steel", "/samples", "/drawings"]) expect(ORDER_CHAIN_PAGES).not.toContain(p);
    for (const p of ["", "/offers", "/di", "/mc"]) expect(ORDER_CHAIN_PAGES).toContain(p);
  });
  it("a flow source that never synced well is not connected; one that synced once is stale, not unconnected", () => {
    expect(flowNotConnected("enquiries", [])).toBe(notConnectedText("Enquiries (terminal / enquiry mails)"));
    expect(flowNotConnected("enquiries", [{ source: "enquiries", finishedAt: null, rows: 0, problem: "No enquiry source" }])).not.toBeNull();
    expect(flowNotConnected("erpTenders", [{ source: "erpTenders", finishedAt: "2026-12-09T15:15:00Z", rows: 5374, problem: "timeout" }])).toBeNull();
  });
});
