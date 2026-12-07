import { describe, expect, it } from "vitest";
import { mcKind, mcRequests, mcsWithoutProdOrder, numbersIn, type McMailRow } from "../../lib/mail/mc.ts";

describe("numbers by the ERP's formats", () => {
  it("contracts, MCs and production orders apart", () => {
    expect(numbersIn("MC for S326Y-00019 and rc25y 00137; MC no L126Y–00030 / SP26Y-00147 for P726Y-00300")).toEqual({
      contractNos: ["S326Y-00019", "RC25Y-00137"],
      mcNos: ["L126Y-00030", "SP26Y-00147"],
      prodOrders: ["P726Y-00300"],
      offerNos: [],
      inspectionNos: [],
    });
  });
  it("an MC SP-number is not read as a production order", () => expect(numbersIn("SP26Y-00147").prodOrders).toEqual([]));
});

describe("kind of mail", () => {
  const k = (subject: string, text: string) => mcKind(subject, text, numbersIn(`${subject}\n${text}`));
  it("request, approval, MC reply, other", () => {
    expect(k("MC request – S326Y-00019", "Kindly issue MC for the above contract.")).toBe("request");
    expect(k("Re: MC request – S326Y-00019", "Approved.\n\nOn 5 Dec 2026, Ravi wrote:\n> Kindly issue MC")).toBe("approval");
    expect(k("Re: MC request – S326Y-00019", "MC no. L126Y-00030 made.\n\nOn 6 Dec wrote:\n> Approved")).toBe("mc_reply");
    expect(k("Invoice for S326Y-00019", "Please find the invoice.")).toBe("other");
  });
  it("'for approval' is a request, not an approval", () => expect(k("MC for approval", "S326Y-00019 MC sent for approval")).toBe("request"));
});

describe("MC requests by thread", () => {
  const row = (r: Partial<McMailRow>): McMailRow => ({ threadId: "t1", receivedAt: new Date("2026-12-01"), kind: "request", contractNos: ["S326Y-00019"], mcNos: [], prodOrders: [], subject: "MC request", sender: "a", gmailId: "g1", ...r });
  const today = new Date("2026-12-07");
  it("Requested, then Approved, then MC issued", () => {
    expect(mcRequests([row({})], new Map(), new Map(), today)[0]).toMatchObject({ status: "Requested", daysWaiting: 6 });
    expect(mcRequests([row({}), row({ kind: "approval", receivedAt: new Date("2026-12-03"), gmailId: "g2" })], new Map(), new Map(), today)[0]).toMatchObject({ status: "Approved", daysWaiting: 6 });
    expect(mcRequests([row({}), row({ kind: "mc_reply", mcNos: ["L126Y-00030"], receivedAt: new Date("2026-12-04"), gmailId: "g3" })], new Map(), new Map(), today)[0]).toMatchObject({ status: "MC issued", mcNos: ["L126Y-00030"], daysWaiting: 6 });
  });
  it("an MC already in the ERP for the contract counts as issued", () => {
    expect(mcRequests([row({})], new Map([["S326Y-00019", ["L126Y-00030"]]]), new Map(), today)[0].status).toBe("MC issued");
  });
  it("threads without a contract no. are left out", () => expect(mcRequests([row({ contractNos: [] })], new Map(), new Map(), today)).toEqual([]));
});

describe("the gap between MC and production order", () => {
  const row = (r: Partial<McMailRow>): McMailRow => ({ threadId: "t1", receivedAt: new Date("2026-12-01"), kind: "request", contractNos: ["S326Y-00019"], mcNos: [], prodOrders: [], subject: "MC request", sender: "a", gmailId: "g1", ...r });
  it("an MC with a production order closes the request", () => {
    const r = mcRequests([row({ kind: "mc_reply", mcNos: ["L126Y-00030"] })], new Map(), new Map([["L126Y-00030", ["P726Y-00300"]]]), new Date("2026-12-07"))[0];
    expect(r).toMatchObject({ status: "Production order raised", prodOrders: ["P726Y-00300"], daysWaiting: null });
  });
  it("ERP MCs with no production order", () => {
    expect(mcsWithoutProdOrder([{ mcNo: "L126Y-00030", contractNo: "S326Y-00019" }, { mcNo: "L126Y-00030", contractNo: "S326Y-00019" }, { mcNo: "L126Y-00031", contractNo: null }], new Map([["L126Y-00031", ["P726Y-00300"]]]))).toEqual([{ mcNo: "L126Y-00030", contractNo: "S326Y-00019" }]);
  });
});
