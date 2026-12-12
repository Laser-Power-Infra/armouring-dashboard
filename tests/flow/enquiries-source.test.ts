import { describe, expect, it } from "vitest";
import { toEnquiryRow, type TenderEnquiry } from "../../lib/flow/sources/enquiries.ts";

const blank: TenderEnquiry = {
  docket: "ENQ-22432-25-26", enquiryDate: "2026-12-10", party: " NTPC ", utility: null, quotationNo: "", quotationDate: null, contractNo: null,
  lostStillScope: null, accountHolder: null, allocatedTo: null, status: null, emailId: null, emailSubject: null, contactNo: null, reverseAuction: null,
  cvaValue: null, category: null, item: null, qty: null, priceBasis: null, alRate: null, cuRate: null, tenderRefNo: null,
  attachment: null, alAlloyRate: null, semiconRate: null, xlpeRate: null, st2Rate: null, steelRate: null, fillerRate: null,
};

describe("Stage 1 enquiries from the merged laser-tender tables", () => {
  it("maps an enquiry row to the flow's EnquiryRow", () => {
    const r = toEnquiryRow({ ...blank, category: "Bugetary", lostStillScope: "STILL_SCOPE", reverseAuction: "yes", qty: "1,250", alRate: "262.5" });
    expect(r).toMatchObject({ docketNo: "ENQ-22432-25-26", party: "NTPC", quotationNo: null, type: "Budgetary", lostOrScope: "Still Scope", reverseAuction: true, tenderQty: 1250, alRate: 262.5, source: "terminal", needsHuman: false });
  });

  it("keeps the terminal's own words and leaves unknown values blank", () => {
    const r = toEnquiryRow({ ...blank, category: "Laser Tender", lostStillScope: "Lost", reverseAuction: "maybe" });
    expect(r).toMatchObject({ type: "Laser Tender", lostOrScope: "Lost", reverseAuction: null, cvaValue: null });
  });

  it("a contract makes Lost / Still Scope read Awarded (laser-tender app/page.tsx:100-111); CVA and the other rates come as typed", () => {
    const r = toEnquiryRow({ ...blank, contractNo: "LC/1", lostStillScope: "Lost", cvaValue: "12.5\n13", xlpeRate: "180", attachment: " x.pdf " });
    expect(r).toMatchObject({ lostOrScope: "Awarded", cvaText: "12.5\n13", xlpeRate: 180, attachment: "x.pdf" });
  });
});
