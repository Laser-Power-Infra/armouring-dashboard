import { describe, expect, it } from "vitest";
import { diKind, diRequests, notRequested, topicOf, type DiMailRow } from "../../lib/mail/di.ts";
import { numbersIn } from "../../lib/mail/mc.ts";

describe("DI mails", () => {
  it("topic by subject", () => {
    expect(topicOf("DI request – S326Y-00019")).toBe("di");
    expect(topicOf("Dispatch instruction for O326Y-214")).toBe("di");
    expect(topicOf("MC request S326Y-00019")).toBe("mc");
    expect(topicOf("Invoice")).toBeNull();
  });
  it("offer and inspection nos, not read as contracts", () => {
    expect(numbersIn("Offer O326Y-214, inspection S326D11-1 / S326111-2 of S326Y-00019")).toMatchObject({ offerNos: ["O326Y-214"], inspectionNos: ["S326111-2", "S326D11-1"], contractNos: ["S326Y-00019"] });
  });
  it("request, finance approval, marketing approval", () => {
    expect(diKind("DI request S326Y-00019", "Kindly issue DI for the inspected qty.", "a@x.com", [])).toBe("request");
    expect(diKind("Re: DI request", "Approved, payment received.\n\nOn 5 Dec wrote:\n> Kindly issue", "fin@x.com", [])).toBe("finance_approval");
    expect(diKind("Re: DI request", "Approved.", "fin@x.com", ["fin@x.com"])).toBe("finance_approval");
    expect(diKind("Re: DI request", "Approved, go ahead.", "ravi@x.com", ["fin@x.com"])).toBe("marketing_approval");
    expect(diKind("Re: DI request", "Pending for approval from finance.", "ravi@x.com", [])).toBe("request");
  });
});

describe("DI requests by thread", () => {
  const row = (r: Partial<DiMailRow>): DiMailRow => ({ threadId: "t", receivedAt: new Date("2026-12-01"), kind: "request", contractNos: ["S326Y-00019"], mcNos: [], offerNos: [], inspectionNos: ["S326D11-1"], subject: "DI", gmailId: "g", ...r });
  const today = new Date("2026-12-07");
  const pend = new Set(["S326D11-1"]);
  it("needs both approvals", () => {
    expect(diRequests([row({})], pend, new Set(), today)[0]).toMatchObject({ status: "Requested", daysWaiting: 6 });
    expect(diRequests([row({}), row({ kind: "finance_approval" })], pend, new Set(), today)[0].status).toBe("Finance approved");
    expect(diRequests([row({}), row({ kind: "marketing_approval" })], pend, new Set(), today)[0].status).toBe("Marketing approved");
    expect(diRequests([row({}), row({ kind: "finance_approval" }), row({ kind: "marketing_approval" })], pend, new Set(), today)[0].status).toBe("Approved");
  });
  it("DI entered once the ERP has no DI pending on its inspections", () => {
    expect(diRequests([row({})], new Set(), new Set(), today)[0]).toMatchObject({ status: "DI entered", daysWaiting: null });
  });
  it("inspections with DI pending and no request mail", () => {
    const reqs = diRequests([row({})], pend, new Set(), today);
    const p = (inspectionNo: string, contractNo: string) => ({ inspectionNo, offerNo: null, mcNo: null, contractNo, itemCode: "X", qtyDiPending: 1, inspectionDate: null });
    expect(notRequested([p("S326D11-1", "S326Y-00019"), p("S326D12-1", "S326Y-00020")], reqs).map((x) => x.inspectionNo)).toEqual(["S326D12-1"]);
  });
});
