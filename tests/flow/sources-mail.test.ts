import { describe, expect, it } from "vitest";
import { classifyEnquiryMail, subjectKey, type KnownEnquiries } from "../../lib/flow/sources/enquiry-mail.ts";
import { orderKeysIn, parseMailMapping, parseSfgDocs } from "../../lib/flow/sources/mail-trail.ts";

const known: KnownEnquiries = { dockets: new Set(["ENQ-20799"]), subjects: new Set(["supply of 11 kv xlpe cable"]), tenderRefs: new Set(["GEM/2026/B/1111"]) };
const mail = (o: { sender?: string; subject: string; text?: string; files?: string[] }) => ({
  gmailId: "m1",
  receivedAt: new Date("2026-12-09T05:00:00Z"),
  sender: o.sender ?? "Sales <enquiry@laserpowerinfra.com>",
  subject: o.subject,
  text: o.text ?? "",
  files: (o.files ?? []).map((name) => ({ name, mimeType: "application/pdf", size: 1 })),
});

describe("enquiry mails rule", () => {
  it("makes a clear cable enquiry into a mail enquiry row", () => {
    const v = classifyEnquiryMail(mail({ subject: "Enquiry: 3C x 300 sq mm XLPE armoured cable – 12 km", text: "Please quote FIRM price. Bid no GEM/2026/B/8128109" }), known);
    expect(v.kind).toBe("enquiry");
    expect(v.row).toMatchObject({ source: "mail", needsHuman: false, emailId: "enquiry@laserpowerinfra.com", type: "Tender", tenderRefNo: "GEM/2026/B/8128109", priceBasis: "FIRM", enquiryDate: "2026-12-09" });
  });
  it("holds a mail that looks like an existing enquiry for a person", () => {
    const v = classifyEnquiryMail(mail({ subject: "RE: Supply of 11 KV XLPE cable", text: "Revised enquiry against ENQ-20799-25-26" }), known);
    expect(v.kind).toBe("needs-human");
    expect(v.row?.needsHuman).toBe(true);
    expect(v.row?.needsHumanWhy).toMatch(/ENQ-20799 \(already in the terminal\)/);
    expect(v.row?.needsHumanWhy).toMatch(/same subject/);
  });
  it("holds an enquiry that is not clearly for cables / conductors", () => {
    const v = classifyEnquiryMail(mail({ subject: "Enquiry for transformer and switchgear" }), known);
    expect(v.kind).toBe("needs-human");
    expect(v.why).toMatch(/not cables \/ conductors/);
  });
  it("skips GMD / Ceebuild / UIC mails, outside senders and non-enquiries", () => {
    expect(classifyEnquiryMail(mail({ subject: "Ceebuild enquiry for XLPE cable" }), known).kind).toBe("skip");
    expect(classifyEnquiryMail(mail({ subject: "UIC tender – conductor" }), known).kind).toBe("skip");
    expect(classifyEnquiryMail(mail({ sender: "Buyer <buyer@example.org>", subject: "Enquiry for ACSR conductor" }), known)).toMatchObject({ kind: "skip", row: null });
    expect(classifyEnquiryMail(mail({ subject: "Lunch on Friday" }), known).kind).toBe("skip");
  });
  it("compares subjects without Re:/Fwd:", () => {
    expect(subjectKey("Fwd: RE:  Supply of 11 KV  XLPE cable")).toBe("supply of 11 kv xlpe cable");
  });
});

describe("mail trail", () => {
  it("finds every document number in a text", () => {
    expect(orderKeysIn("SC No: S425Y-00361 & MC NO : L125Y-00691, offer O126Y-296, DI D126Y-1165, LQ26Y-00980, ENQ 20418").map((k) => `${k.type}:${k.key}`).sort()).toEqual(
      ["contract:S425Y-00361", "di:D126Y-1165", "docket:ENQ-20418", "mc:L125Y-00691", "offer:O126Y-296", "quotation:LQ26Y-00980"],
    );
  });
  it("reads Laser rows of the mapping sheet only, with company senders kept and others external", () => {
    const head = ["Logged on", "Mail date", "Company", "Document type", "Status", "File name", "Size KB", "Client / label", "From", "Mail subject", "Docket no. (Sales Enquiry 3)", "PO / LOA no.", "All mail labels", "App to configure in", "Drive link", "Duplicate check", "Mail link"];
    const rows = parseMailMapping([
      head,
      [46360, 46359.5, "Laser", "PO-LOA", "Original", "po.pdf", 10, "x", "Buyer <buyer@example.org>", "Re-opening of MC - SC No: S425Y-00361", "ENQ 20418", "NSPL/2026-27/RDSS/008", "N8N-REVIEW, PGCIL-DPO01", "", "https://drive/x", "", "https://mail/x"],
      [46360, 46359.5, "Laser", "Invoice-GRN", "Original", "a.pdf", 10, "x", "Accounts <sajal@laserpowerinfra.com>", "Bill", "", "COPIES", "", "", "https://drive/y", "", ""],
      [46360, 46359.5, "GMD", "PO-LOA", "Original", "g.pdf", 10, "x", "x <x@laserpowerinfra.com>", "S426Y-00001", "", "", "", "", "", "", ""],
    ]);
    expect(rows.map((r) => `${r.keyType}:${r.orderKey}`)).toEqual(["contract:S425Y-00361", "docket:ENQ-20418", "partyOrder:NSPL/2026-27/RDSS/008", "party:DPO01"]);
    expect(rows[0]).toMatchObject({ from: "external", mailDate: "2026-12-03", docType: "PO-LOA", link: "https://mail/x", source: "mail-mapping" });
    expect(JSON.stringify(rows)).not.toMatch(/example\.org/);
  });
  it("reads SFG uploaded documents against contract lines and DIs", () => {
    const rows = parseSfgDocs(
      [{ vrno: "S426Y-00036", row_key: "S426Y-00036|9|FC6200002", doc_type: "GTP", file_name: "a.pdf", uploaded_at: "2026-12-08 10:16:42", web_link: "https://drive/a" }],
      [{ di_no: "S426Y-00036|8|D126Y-1165", file_name: "Nomination for testing.pdf", uploaded_at: "2026-12-08 06:08:50", web_link: "https://drive/b" }],
    );
    expect(rows.map((r) => [r.keyType, r.orderKey, r.docType, r.mailDate])).toEqual([
      ["contract", "S426Y-00036", "GTP", "2026-12-08"],
      ["contract", "S426Y-00036", "Nomination for testing", "2026-12-08"],
      ["di", "D126Y-1165", "Nomination for testing", "2026-12-08"],
    ]);
  });
});
