import { describe, expect, it } from "vitest";
import { companySender, docNo, isoDay, istDay, readSheetTab, requireColumns } from "../../lib/flow/sources/util.ts";
import { parseContractDump, parseQuotationDump, parseTenderDump } from "../../lib/flow/sources/erp-dumps.ts";
import { diffContractLines, parseContractExecution, parseMcList, parsePendingDocs, toContractLine } from "../../lib/flow/sources/sfg-contracts.ts";
import { parsePowerBiHome, parsePowerBiTva } from "../../lib/flow/sources/powerbi.ts";
import { contractCosts, parseQuotedCosts } from "../../lib/flow/sources/contract-cost.ts";
import { mergeTenders, parseDashboardTender, parseEmd, parseExecutiveTenders, refKey } from "../../lib/flow/sources/tender-dashboard.ts";
import { docketKey, terminalLinks } from "../../lib/flow/sources/terminal.ts";
import { employeeLookup, parseEmployees } from "../../lib/flow/sources/employees.ts";

void readSheetTab; // fetcher: exercised by the LAN probe, not here

describe("util", () => {
  it("reads every date form the sources use", () => {
    expect(isoDay("21-dec-2018")).toBe("2018-12-21");
    expect(isoDay("09-DEC-26")).toBe("2026-12-09");
    expect(isoDay(46325)).toBe("2026-10-30");
    expect(isoDay("2025-01-07 00:00:00")).toBe("2025-01-07");
    expect(isoDay("01.07.2024")).toBe("2024-07-01");
    expect(isoDay("")).toBeNull();
    expect(isoDay("soon")).toBeNull();
    expect(istDay("2026-03-31T18:30:00.000Z")).toBe("2026-04-01");
  });
  it("treats the ERP's 0 / NA as no document", () => {
    expect(docNo("0")).toBeNull();
    expect(docNo("NA")).toBeNull();
    expect(docNo(" lq24y-01008 ")).toBe("LQ24Y-01008");
  });
  it("keeps company senders only", () => {
    expect(companySender("Sales <Enquiry@LaserPowerInfra.com>")).toBe("enquiry@laserpowerinfra.com");
    expect(companySender("Someone <someone@example.org>")).toBe("external");
    expect(companySender("")).toBeNull();
  });
  it("fails loudly when a needed column is renamed", () => {
    expect(() => requireColumns([["A", "B"]], "TAB", ["A", "C"])).toThrow("TAB: column(s) not found: C");
  });
});

describe("ERP dumps", () => {
  it("parses TENDER DUMP by header name", () => {
    const rows = parseTenderDump([
      ["VRNO", "VRDATE", "TENDER REFNO", "UTILITY NAME", "CUSTOMER NAME", "TENDER DESC", "TENDER TYPE NAME", "DUE DATE", "BID SUBMITTED DATE", "MIN QTN AMT (LAKHS)", "MAX QTN AMT (LAKHS)"],
      ["TM18Y-00001", "21-dec-2018", "SOUTHCO/AB CABLE/09", "SOUTHCO", "SOUTHCO", "LT AB cable", "TENDER DIRECT", "11-jun-2019", "27-nov-2018", 28.88, 1485],
      ["", "21-dec-2018", "x"],
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tenderVrno: "TM18Y-00001", vrDate: "2018-12-21", dueDate: "2019-06-11", minQtnLakh: 28.88, aiRelevance: null, won: null });
  });
  it("parses QTN DUMP whatever the column order", () => {
    const [q] = parseQuotationDump([
      ["SLNO", "QUOTATION_NO", "CONTRACT_NO", "ENQUIRY_NO", "TENDER_VRNO", "QUOTATION_DATE", "QUOTATION_QTY", "OUR_STAFF_MASTER_CODE", "CLOSED_FLAG"],
      [3, "LB19Y-00001", "", "E219805-002", "", "05-aug-2019", 1, 10022, "NA"],
    ]);
    expect(q).toMatchObject({ quotationNo: "LB19Y-00001", slno: 3, contractNo: null, enquiryNo: "E219805-002", tenderVrno: null, quotationDate: "2019-08-05", qty: 1, staffCode: "10022" });
  });
  it("parses CONT DUMP", () => {
    const [c] = parseContractDump([
      ["CONTRACT_NO", "CONTRACT_DATE", "SLNO", "QUOTATION_NO", "QUOTATION_SLNO", "TENDER_VRNO", "CONTRACT_QTY", "CANCELLED_QTY", "INVOICE_QTY", "MFG_CLRN_QTY", "BALANCE", "CONT_VALUE", "PARTY_ORDER_NO"],
      ["S118Y-00110", "24-may-2018", 1, "LQ18Y-00234", 1, "", 99.978, 1300.022, 99.978, 99.978, 0, 34708520, "APIL/PO NO. 87"],
    ]);
    expect(c).toMatchObject({ contractNo: "S118Y-00110", slno: 1, contractDate: "2018-05-24", quotationNo: "LQ18Y-00234", tenderVrno: null, contractQty: 99.978, balance: 0, value: 34708520 });
  });
});

const openRow = (o: Record<string, string | null>) => ({
  VRNO: "S324Y-00081", SLNO: "1", VRDATE: "2025-01-07 00:00:00", ITEM_CODE: "FA1300002", ITEM_NAME: "3C X 185 XLPE", UM: "KM", ACC_CODE: "DKR01", ACC_NAME: "KRYFS",
  PARTYREFNO: "06261043202740", QTYORDER: "149", QTYCANCELLED: "48.416", NET_QTYORDER: "100.584", MC_QTY: "100.584", BAL_MC_QTY: "0", INSPO_QTY: "101.292", INSPE_QTY: "101.292",
  DIDM_QTY: "100.073", BILLED: "100.073", ENQUIRY_VRNO: "E224106-001", QUOTATION_VRNO: "LQ24Y-01008", QUOTATION_SLNO: "1", TENDER_VRNO: null, EMP_CODE: "10022", EMP_NAME: "ANIRUDDHA BANERJEE",
  LEVEL_3_NAME: "CABLES", PRICE_BASIS: "VARIABLE", RATE: "985000", BASIC_AMT: "146765000", VRNO_SO: "L125Y-00011(4.7),SP25Y-00125(3.4)", ...o,
});

describe("SFG contract execution (live source)", () => {
  it("maps an open contract line with its progress and golden thread", () => {
    const [l] = parseContractExecution([openRow({})]);
    expect(l).toMatchObject({ contractNo: "S324Y-00081", quotationNo: "LQ24Y-01008", enquiryNo: "E224106-001", tenderVrno: null, qtyNet: 100.584, qtyMc: 100.584, qtyOffered: 101.292, qtyDi: 100.073, qtyToBill: 0.511, source: "open_contract" });
    expect(l.mcNos).toEqual([{ mcNo: "L125Y-00011", qty: 4.7 }, { mcNo: "SP25Y-00125", qty: 3.4 }]);
  });
  it("keeps the open-contract row when a line is in both views, and drops non-cable lines", () => {
    const lines = parseContractExecution([openRow({})], [openRow({ BILLED: "1" }), openRow({ SLNO: "2", LEVEL_3_NAME: "VALVES" }), openRow({ SLNO: "3", ENQUIRY_VRNO: "0" })]);
    expect(lines.map((l) => [l.slno, l.source, l.qtyBilled])).toEqual([[1, "open_contract", 100.073], [3, "bal_mc_ag_contract", 100.073]]);
    expect(lines[1].enquiryNo).toBeNull();
  });
  it("parses VRNO_SO lists", () => {
    expect(parseMcList("L226Y-00001(25), L226Y-00006(25)")).toEqual([{ mcNo: "L226Y-00001", qty: 25 }, { mcNo: "L226Y-00006", qty: 25 }]);
    expect(parseMcList(null)).toEqual([]);
  });
  it("flags differences between two sources, ignoring leading zeros of a PO no.", () => {
    const live = parseContractExecution([openRow({})]).map(toContractLine);
    const dump = [{ ...live[0], partyOrderNo: "6261043202740", invoiceQty: 104.9 }];
    expect(diffContractLines(dump, live)).toEqual([{ contractNo: "S324Y-00081", slno: 1, field: "invoiceQty", a: 104.9, b: 100.073 }]);
  });
  it("lists documents waiting for the next stage", () => {
    const docs = parsePendingDocs(
      [{ OFFER_VRNO: "O126Y-616", SLNO: "2", OFFER_DATE: "2026-09-24 00:00:00", MC_VRNO: "L126Y-00322", CONTRACT_VRNO: "S426Y-00179", CONTRACT_SLNO: "2", ITEM_CODE: "FA1300004", NET_OFFER_QTY: "0.5", BAL_INSP_QTY: "0.25", INSP_PROPOSE_DATE: "2026-09-24 00:00:00" }],
      [{ INSPECTION_VRNO: "S126D04-2", INSPECTION_SLNO: "1", INSPECTION_DATE: "2026-12-04 00:00:00", MC_VRNO: "L125Y-00691", ITEM_CODE: "FA0700008", INSPECTION_QTY: "1.485", BAL_DI_QTY: "1.485" }],
      [{ DI_NO: "D126Y-1225", DI_DATE: "2026-11-23 00:00:00", MC_NO: "L126Y-00030", MC_SLNO: "1", CONTRACT_NO: "S426Y-00016", CONTRACT_SLNO: "1", ITEM_CODE: "FA1300010", DI_QTY: "0.498", BAL_TO_SALE: "0.001" }],
    );
    expect(docs.map((d) => [d.stage, d.docNo, d.contractNo, d.qtyPending])).toEqual([["inspection", "O126Y-616", "S426Y-00179", 0.25], ["di", "S126D04-2", null, 1.485], ["invoice", "D126Y-1225", "S426Y-00016", 0.001]]);
  });
});

const HOME = [
  ["CONT NO", "VRDATE", "ITEM_CODE", "ITEM_NAME", "Sum of NET_QTYORDER", "ORDER_VAL", "MC QTY", "BAL MC", "BAL_MC_VAL", "OFFER", "INSP", "DI QTY", "BAL_DI", "BAL_DI_VAL", "BILLED", "BAL_BILL", "BAL_BILL_VAL", "RATE", "FREIGHT_RATE", "Today's PV Rate", "SALE RATE INC PV", "TDR COST", "T VA %", "WR COST", "W VA %", "PV Applicable Date"],
  ["S426Y-00215", 46325, "FA2900016", "COVERED CONDUCTOR 1C X 120", 24.77, 0.91, 21, 3.77, 0.14, "", "", "", 24.77, 0.91, 0, 24.77, 0.91, 365760, 18290, 0, 365760, 147167.22, 1.4853, 0],
];
const TVA = [
  ["ACC_NAME", "CONT NO", "VRDATE", "ITEM_CODE", "ITEM_NAME", "BAL_MC_VAL", "Today's PV Rate", "BAL_BILL_QTY", "BAL_BILL_VAL_CR", "T VA %", "TVA VALUE"],
  ["LASER POWER & INFRA LTD.", "S426Y-00036", 46150, "FC0700009", "ACSR RACCOON", 0, 0, 2013.27, 18.95, 0.1554, 2.94],
  ["X", "S426Y-00215", 46325, "FA2900016", "", 0.14, 0, 24.77, 0.91, 1.4853, 0.5],
];

describe("Power BI Master Data (cross-check) and contract cost", () => {
  it("parses the HOME tab with crore values in Rs", () => {
    const [h] = parsePowerBiHome(HOME);
    expect(h).toMatchObject({ contractNo: "S426Y-00215", contractDate: "2026-10-30", qtyMc: 21, qtyMcBalance: 3.77, qtyOffered: null, orderValueRs: 9_100_000, todayRateCost: 147167.22, todayVaPct: 1.4853, workingRateCost: 0 });
    expect(parsePowerBiTva(TVA)[0]).toMatchObject({ contractNo: "S426Y-00036", qtyBillBalance: 2013.27, balBillValueRs: 189_500_000 });
  });
  it("prefers HOME cost rows and adds TVA-only lines; a 0 working cost means not filled", () => {
    const c = contractCosts(HOME, TVA);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ contractNo: "S426Y-00215", todayRateCost: 147167.22, workingRateCost: null, workingVaPct: null, source: "home" });
    expect(c[1]).toMatchObject({ contractNo: "S426Y-00036", todayRateCost: null, todayVaPct: 0.1554, source: "tva" });
  });
  it("parses CLAUDE COSTINGS item costing (Claude and Touhid side by side)", () => {
    const head = ["Item ID", "ENQ Docket", "Party", "Utility", "Quotation No", "Party item name", "ERP item", "ERP code", "Qty (km)", "Category", "RM cost/km (Claude)", "RM cost/km (Touhid)", "Drum/km (Claude - input)", "Drum/km (Touhid)", "MFG % (Claude)", "MFG % (Touhid)", "EXW/km (Claude)", "EXW/km (Touhid)"];
    const [q] = parseQuotedCosts([head, ["IT002", "ENQ-21330", "SCC", "Open Market", "LQ26Y-00980", "1CX300", "1 C X 300 s CU/ARD", "fa0700034", 0.12, "LT", 4204094.57, 4018247, 0, 13372, 0.2, 0.4, 5070140, 5625545.8], ["", "x"]]);
    expect(q).toMatchObject({ itemId: "IT002", quotationNo: "LQ26Y-00980", itemCode: "FA0700034", claude: { rmCostPerKm: 4204094.57, mfgPct: 0.2, exWorksPerKm: 5070140 }, touhid: { drumPerKm: 13372, exWorksPerKm: 5625545.8 } });
  });
});

describe("Tender Executive Dashboard", () => {
  it("normalises reference numbers", () => {
    expect(refKey("Bid No. GEM/2026/B/8128109 dated 1-Dec")).toBe("GEM/2026/B/8128109");
    expect(refKey("Tender Enquiry No.: TPCODL/CCG/23-24/013")).toBe("TPCODL/CCG/23-24/013");
  });
  it("reads the executive register, with the ERP tender no. from the encoded attachment name", () => {
    const [e] = parseExecutiveTenders([{ id: "a", docketNo: "10773", tenderNoNitNo: "Tender Enquiry No.: TPCODL/CCG/23-24/013", managementDecision: "YES", participated: true, currentStatus: "We are L1", diffPercentFromL1: -0.265, lastDateOfSubmission: "2023-07-30T18:30:00.000Z", attachmentUrl: "https://x/get?FILENAME=TENDER%20COSTING_Files_%2FTM23Y-00111.TOTAL.xlsx", emdAmountRs: 1000000 }]);
    expect(e).toMatchObject({ docketNo: "10773", tenderVrno: "TM23Y-00111", lastDate: "2023-07-31", participated: true, diffFromL1Pct: -0.265 });
    expect(parseExecutiveTenders([{ id: "b", docketNo: "-" }])[0].docketNo).toBeNull();
  });
  it("keeps no contact data from the EMD register", () => {
    const [m] = parseEmd([{ id: "x", tmNo: "TM21Y-00690", emdAmt: "1485000", contactEmailId: "someone@example.org", contactNo: "99999", address: "street", emdType: "CASH" }]);
    expect(m).toMatchObject({ tenderVrno: "TM21Y-00690", emdAmount: 1485000, emdType: "CASH" });
    expect(JSON.stringify(m)).not.toMatch(/example\.org|99999|street/);
  });
  it("merges dashboard fields into ERP tenders by TM no., then by reference no.", () => {
    const erp = parseTenderDump([["VRNO", "VRDATE", "TENDER REFNO"], ["TM23Y-00111", "01-jul-2023", "OTHER"], ["TM23Y-00200", "01-jul-2023", "GEM/2023/B/1"], ["TM23Y-00300", "01-jul-2023", "none"]]);
    const exec = parseExecutiveTenders([
      { id: "a", attachmentUrl: "%2FTM23Y-00111.x", participated: true, currentStatus: "Awarded", managementDecision: "YES" },
      { id: "b", tenderNoNitNo: "Bid GEM/2023/B/1", participated: false, reason: "Not Qualified", currentStatus: "Not Participated" },
    ]);
    const { rows, matched } = mergeTenders(erp, exec);
    expect(matched).toBe(2);
    expect(rows[0]).toMatchObject({ participation: "Post", won: true, approvals: { apm: "YES" } });
    expect(rows[1]).toMatchObject({ participation: "Not participated", participationReason: "Not Qualified", won: false });
    expect(rows[2].participation).toBeNull();
  });
  it("maps a live dashboard tender row (Stage 0 links: docket, contract, LOI/PO)", () => {
    const d = parseDashboardTender({ id: "t1", referenceNo: "GEM/2026/B/8128109", aiRelevanceValid: true, aiRelevanceReason: "ACSR", app: "Y", aps: "Y", apm: "N", assignedTo: "AKASH", participated: false, reason: "Price", docketNo: "ENQ-21000-25-26", contractNo: "s426y-00001", ourRank: "L3", nameOfRank1: "X LTD" });
    expect(d).toMatchObject({ aiRelevance: "Y", approvals: { app: "Y", aps: "Y", apm: "N" }, participation: "Not participated", contractNo: "S426Y-00001", result: { ourRank: "L3", l1: "X LTD" } });
  });
});

describe("terminal links and dockets", () => {
  it("reduces every docket form to one key", () => {
    for (const v of ["ENQ-20799-25-26", "ENQ-20799", "ENQ 20799", "enq20799", "20799"]) expect(docketKey(v)).toBe("ENQ-20799");
    expect(docketKey("-")).toBeNull();
  });
  it("builds per-docket page links", () => {
    expect(terminalLinks.costing("ENQ-20799-25-26")).toBe("http://192.168.1.190:4173/costing/ENQ-20799-25-26");
    expect(terminalLinks.report("erp-contracts")).toBe("http://192.168.1.190:4173/reports?tab=erp-contracts");
  });
});

describe("employees", () => {
  it("keeps Laser staff with work fields only", () => {
    const list = parseEmployees([
      { EMP_CODE: "10022", ENTITY_CODE: "LP", EMP_NAME: "ANIRUDDHA BANERJEE", DEPT_NAME: "MARKETING", DESIG_NAME: "VICE PRESIDENT", COST_NAME: "LCPP - MANUFACTURING -HO", CATEGORY: "STAFF", MOBILE: "9999999999", JOIN_DATE: "2010-01-01", CARDNO: "L1" },
      { EMP_CODE: "20010", ENTITY_CODE: "GM", EMP_NAME: "GMD PERSON", DEPT_NAME: "PRODUCTION", DESIG_NAME: "MANAGER", COST_NAME: null, CATEGORY: "STAFF", MOBILE: null, JOIN_DATE: null, CARDNO: null },
    ]);
    expect(list).toEqual([{ empCode: "10022", name: "ANIRUDDHA BANERJEE", department: "MARKETING", designation: "VICE PRESIDENT", costCentre: "LCPP - MANUFACTURING -HO", category: "STAFF" }]);
    expect(employeeLookup(list)(10022)?.name).toBe("ANIRUDDHA BANERJEE");
    expect(employeeLookup(list)("20010")).toBeNull();
  });
});
