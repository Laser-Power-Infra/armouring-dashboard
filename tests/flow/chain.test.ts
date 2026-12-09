// Business Flow – Phase A golden thread, leaks, clocks, accountability and Order P&L on inline fixtures.
import { describe, expect, it } from "vitest";
import { accountability, approvalsStuck, escalationOf, summarise } from "../../lib/flow/accountability.ts";
import { buildChain, chainNumbers, contractLeaks, docketOf, itemsFor, refs, stageCounts, type ChainInput, type LiveLine } from "../../lib/flow/chain.ts";
import { buildClocks, NO_LIMIT, percentile, responseSummary, type StageLimit } from "../../lib/flow/clocks.ts";
import { bomCostOn, fyOf, fyRange, kmFactor, profitLines, profitRows, rateOn, THRESHOLD_NOT_SET, type ProfitInput } from "../../lib/flow/profit.ts";
import type { ContractLine, EnquiryRow, QuotationLine, TenderRow } from "../../lib/flow/types.ts";

const tender = (o: Partial<TenderRow> & { tenderVrno: string }): TenderRow => ({
  tenderRefNo: null, vrDate: null, utility: null, customer: null, description: null, tenderType: null, dueDate: null, bidSubmitted: null, minQtnLakh: null, maxQtnLakh: null,
  aiRelevance: null, approvals: null, assignedTo: null, participation: null, participationReason: null, result: null, emd: null, won: null, ...o,
});
const enquiry = (o: Partial<EnquiryRow> & { docketNo: string }): EnquiryRow => ({
  enquiryDate: null, party: null, utility: null, quotationNo: null, contractNo: null, lostOrScope: null, quotationDate: null, accountHolder: null, allocatedTo: null, status: null,
  emailId: null, emailSubject: null, contactNo: null, reverseAuction: null, cvaValue: null, type: null, item: null, tenderQty: null, priceBasis: null, alRate: null, cuRate: null,
  tenderRefNo: null, source: "terminal", needsHuman: false, needsHumanWhy: null, ...o,
});
const qline = (o: Partial<QuotationLine> & { quotationNo: string; slno: number }): QuotationLine => ({
  quotationDate: null, tenderVrno: null, enquiryNo: null, enquirySlno: null, accCode: null, client: null, projectName: null, itemCode: null, itemName: null, um: null, qty: null,
  value: null, rate: null, staffCode: null, closed: null, contractNo: null, contractQty: null, ...o,
});
const cline = (o: Partial<ContractLine> & { contractNo: string; slno: number }): ContractLine => ({
  contractDate: null, customerCode: null, itemCode: null, itemName: null, partyOrderNo: null, partyOrderDate: null, quotationNo: null, quotationSlno: null, tenderVrno: null, um: null,
  rate: null, contractQty: null, cancelledQty: null, invoiceQty: null, mfgClearanceQty: null, balance: null, value: null, ...o,
});
const live = (o: Partial<LiveLine> & { contractNo: string; slno: number; itemCode: string }): LiveLine => ({
  contractDate: null, accCode: null, party: null, poNo: null, quotationNo: null, tenderNo: null, owner: null, itemName: null, um: null, rate: null,
  qtyOrdered: 0, qtyOffered: 0, qtyInspected: 0, qtyDi: 0, qtyBilled: 0, ...o,
});

// One full thread (tender → enquiry → quotation → SC → MC → production order), plus loose documents.
const input: ChainInput = {
  tenders: [
    tender({ tenderVrno: "TM26Y-00010", tenderRefNo: "GEM/2026/B/8128109", vrDate: "2026-10-01", customer: "WBSEDCL", won: true }),
    tender({ tenderVrno: "TM26Y-00011", tenderRefNo: "GEM/2026/B/9000001", vrDate: "2026-10-02", won: false }),
    tender({ tenderVrno: "TM26Y-00012", tenderRefNo: "GEM/2026/B/9000002", vrDate: "2026-11-01", dueDate: "2026-11-20", participation: "Post", approvals: { app: "Y", aps: "N", apm: null } }),
  ],
  enquiries: [
    enquiry({ docketNo: "ENQ-10001-25-26", enquiryDate: "2026-10-03", quotationNo: "LQ26Y-00749", contractNo: "S426Y-00136", allocatedTo: "AKASH", accountHolder: "SUMIT", tenderRefNo: "GEM/2026/B/8128109" }),
    enquiry({ docketNo: "ENQ-10002-25-26", enquiryDate: "2026-10-05", quotationNo: "LQ26Y-00999", allocatedTo: "RITWICK" }), // quotation not in QTN DUMP
    enquiry({ docketNo: "ENQ-10003-25-26", enquiryDate: "2026-10-06", lostOrScope: "Lost", allocatedTo: "PRITIKANA" }),
    enquiry({ docketNo: "MAIL-abc", source: "mail", needsHuman: true, needsHumanWhy: "Looks like ENQ-10001" }),
  ],
  quotations: [
    qline({ quotationNo: "LQ26Y-00749", slno: 1, quotationDate: "2026-10-08", tenderVrno: "TM26Y-00010", itemCode: "FG1", itemName: "3C x 95 sqmm", qty: 10, um: "KM", value: 1_000_000, rate: 100_000 }),
    qline({ quotationNo: "LQ26Y-00749", slno: 2, quotationDate: "2026-10-08", tenderVrno: "TM26Y-00010", itemCode: "FG2", qty: 5, um: "KM", value: 400_000 }),
    qline({ quotationNo: "LQ26Y-00800", slno: 1, quotationDate: "2026-10-20", itemCode: "FG3", contractNo: "S426Y-00999" }), // no tender / enquiry; claims a contract CONT DUMP lacks
  ],
  contracts: [
    cline({ contractNo: "S426Y-00136", slno: 1, contractDate: "2026-11-01", itemCode: "FG1", itemName: "3C x 95 sqmm", quotationNo: "LQ26Y-00749", quotationSlno: 1, tenderVrno: "TM26Y-00010", um: "KM", contractQty: 9, cancelledQty: 1, mfgClearanceQty: 6, balance: 3, value: 1_000_000, rate: 100_000, partyOrderNo: "PO-1" }),
    cline({ contractNo: "S426Y-00137", slno: 1, contractDate: "2026-11-05", itemCode: "FG9", quotationNo: null, contractQty: 10, mfgClearanceQty: 4, balance: 4 }), // leak: 4+4+0 ≠ 10
  ],
  live: [
    live({ contractNo: "S426Y-00136", slno: 1, itemCode: "FG1", qtyOrdered: 9, qtyOffered: 5, qtyInspected: 5, qtyDi: 4, qtyBilled: 4, owner: "SUMIT", rate: 100_000, quotationNo: "LQ26Y-00749", poNo: "PO-1" }),
    live({ contractNo: "S426Y-00200", slno: 1, itemCode: "FG7", contractDate: "2026-12-01", qtyOrdered: 2, owner: "ANISH", quotationNo: "LQ26Y-00749" }), // open line CONT DUMP does not have yet
  ],
  mcs: [{ mcNo: "L426Y-00050", slno: 1, contractNo: "S426Y-00136", itemCode: "FG1", qty: 6 }],
  prodOrders: [{ prodOrder: "P726Y-00300", mcNo: "L426Y-00050", contractNo: "S426Y-00136", fgItemCode: "FG1" }],
};

describe("golden thread", () => {
  const { items, unlinked, leaks } = buildChain(input);
  const byKey = new Map(items.map((i) => [i.key, i]));

  it("links tender → enquiry → quotation → SC → MC → production order on one item", () => {
    const sc = byKey.get("SC:S426Y-00136/1")!;
    expect(sc.tender?.tenderVrno).toBe("TM26Y-00010");
    expect(sc.enquiry?.docketNo).toBe("ENQ-10001-25-26");
    expect(sc.quotationLines.map((q) => `${q.quotationNo}/${q.slno}`)).toEqual(["LQ26Y-00749/1"]);
    expect(sc.mcs.map((m) => m.mcNo)).toEqual(["L426Y-00050"]);
    expect(sc.prodOrders.map((p) => p.prodOrder)).toEqual(["P726Y-00300"]);
    expect(sc.stage).toBe("prodOrder");
    expect(sc.contractSource).toBe("both");
    expect(sc.live?.owner).toBe("SUMIT");
  });

  it("gives every item exactly one stage; a quotation line no contract came from is its own item", () => {
    expect(byKey.get("QT:LQ26Y-00749/2")?.stage).toBe("quotation");
    expect(byKey.has("QT:LQ26Y-00749/1")).toBe(false); // consumed by the SC line
    expect(byKey.has("ENQ:ENQ-10001-25-26")).toBe(false); // reached through the quotation
    expect(byKey.has("TM:TM26Y-00010")).toBe(false);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it("takes an open line CONT DUMP does not have from the live SFG source", () => {
    const l = byKey.get("SC:S426Y-00200/1")!;
    expect(l.contractSource).toBe("live");
    expect(l.stage).toBe("contract");
  });

  it("keeps lost tenders and enquiries, marked lost, never dropped", () => {
    const t = byKey.get("TM:TM26Y-00011")!;
    expect(t.lost).toBe(true);
    expect(t.red).toBe(false);
    expect(byKey.get("ENQ:ENQ-10003-25-26")?.lost).toBe(true);
  });

  it("puts a doubtful mail on no stage (red, waits for a person)", () => {
    const m = byKey.get("ENQ:MAIL-abc")!;
    expect(m.stage).toBeNull();
    expect(m.stageFlag).toBe("none");
    expect(m.red).toBe(true);
  });

  it("flags two stages when sources disagree", () => {
    const e = byKey.get("ENQ:ENQ-10002-25-26")!;
    expect(e.stageFlag).toBe("two");
    expect(e.stageWhy).toMatch(/LQ26Y-00999/);
    expect(byKey.get("QT:LQ26Y-00800/1")?.stageFlag).toBe("two"); // QTN DUMP says S426Y-00999
  });

  it("lists what is unlinked", () => {
    const kinds = unlinked.map((u) => `${u.kind}:${u.doc}`);
    expect(kinds).toContain("contractNoQuotation:S426Y-00137/1");
    expect(kinds).toContain("quotationNoTenderOrEnquiry:LQ26Y-00800");
    expect(kinds).toContain("enquiryQuotationMissing:ENQ-10002-25-26");
    expect(kinds).toContain("quotationPending:GEM/2026/B/9000002");
  });

  it("finds leaks: SC qty = MC made + MC balance + cancelled, and CONT DUMP vs live", () => {
    expect(leaks.find((l) => l.contractNo === "S426Y-00137" && l.kind === "scQty")?.diff).toBe(-2);
    expect(leaks.some((l) => l.contractNo === "S426Y-00136")).toBe(false); // net 9 + cancelled 1 = 6 + 3 + 1; live 9
    expect(byKey.get("SC:S426Y-00137/1")?.red).toBe(true);
  });

  it("closes a quotation past the MD's validity (kept, lapsed), and keeps all open when it is not set", () => {
    const lapsed = buildChain({ ...input, quotationOpenDays: 30, today: "2026-12-10" }).items.find((i) => i.key === "QT:LQ26Y-00749/2")!;
    expect(lapsed).toMatchObject({ lost: true, stage: "quotation" });
    expect(lapsed.lostWhy).toMatch(/lapsed/);
    expect(byKey.get("QT:LQ26Y-00749/2")?.lost).toBe(false);
  });

  it("counts items per stage", () => {
    const c = stageCounts(items);
    expect(c.prodOrder.items).toBe(1);
    expect(c.tender.lost).toBe(1);
    expect(c.none.items).toBe(1);
  });

  it("finds an item by any number on its chain", () => {
    expect(itemsFor(items, "P726Y-00300").map((i) => i.key)).toEqual(["SC:S426Y-00136/1"]);
    expect(itemsFor(items, "gem/2026/b/8128109").map((i) => i.key)).toContain("SC:S426Y-00136/1");
    expect(itemsFor(items, "ENQ 10001").map((i) => i.key)).toContain("SC:S426Y-00136/1");
    expect(chainNumbers(byKey.get("SC:S426Y-00136/1")!).has("PO-1")).toBe(true);
  });
});

describe("tender dashboard links", () => {
  it("links tender → enquiry by docket (primary) and flags a different ERP tender", () => {
    const { items, unlinked } = buildChain({
      tenders: [tender({ tenderVrno: "REF:GEM/1", tenderRefNo: "GEM/1", docketNo: "20799" }), tender({ tenderVrno: "TM26Y-00099", tenderRefNo: "GEM/2" })],
      enquiries: [enquiry({ docketNo: "ENQ-20799-25-26", quotationNo: "LQ26Y-00001" })],
      quotations: [qline({ quotationNo: "LQ26Y-00001", slno: 1, tenderVrno: "TM26Y-00099" })],
      contracts: [],
    });
    expect(items.find((i) => i.key === "QT:LQ26Y-00001/1")?.tender?.tenderRefNo).toBe("GEM/1");
    expect(unlinked.some((u) => u.kind === "sourceMismatch")).toBe(true);
  });
  it("normalises dockets", () => {
    expect(docketOf("ENQ-20799-25-26")).toBe("ENQ-20799");
    expect(docketOf("20799")).toBe("ENQ-20799");
    expect(refs("LQ26Y-00749, LQ26Y-00750 & 0")).toEqual(["LQ26Y-00749", "LQ26Y-00750"]);
  });
  it("compares CONT DUMP with the live line field by field", () => {
    const { unlinked } = buildChain({
      tenders: [], enquiries: [], quotations: [],
      contracts: [cline({ contractNo: "S1", slno: 1, itemCode: "X", rate: 10, invoiceQty: 3, partyOrderNo: "A" })],
      live: [live({ contractNo: "S1", slno: 1, itemCode: "X", rate: 12, qtyBilled: 3, poNo: "B" })],
    });
    expect(unlinked.filter((u) => u.kind === "sourceMismatch").map((u) => u.why.split(":")[0]).sort()).toEqual(["LOI / PO no.", "Rate"]);
  });
  it("flags live progress running ahead of the order", () => {
    const l = contractLeaks(cline({ contractNo: "S1", slno: 1 }), live({ contractNo: "S1", slno: 1, itemCode: "X", qtyOrdered: 5, qtyOffered: 6 }), null);
    expect(l.map((x) => x.kind)).toEqual(["execution"]);
  });
});

const limits = (days: Partial<Record<number, number>>): StageLimit[] =>
  Array.from({ length: 17 }, (_, n) => ({ stage: n, label: `S${n}`, standardDays: days[n] ?? null, owner: n === 4 ? "PLANNER" : null, backup: null, hod: n === 2 ? "HOD SALES" : null, escalateTo: null }));

describe("response clocks", () => {
  it("measures enquiry → first quotation, with no limit set as 'MD to give' (not red)", () => {
    const rows = buildClocks(input, limits({}), "2026-12-10");
    const e = rows.find((r) => r.key === "ENQ-10001-25-26")!;
    expect(e).toMatchObject({ gapId: "enqToQuote", from: "2026-10-03", to: "2026-10-08", days: 5, open: false, ball: "Us", status: NO_LIMIT, late: false, owner: "AKASH" });
  });
  it("is late past the stage limit, and the ball is with the customer from quotation to SC", () => {
    const rows = buildClocks(input, limits({ 2: 3, 3: 10 }), "2026-12-10");
    expect(rows.find((r) => r.key === "ENQ-10001-25-26")?.status).toBe("Late");
    const q = rows.find((r) => r.key === "LQ26Y-00749")!;
    expect(q).toMatchObject({ gapId: "quoteToSc", ball: "Customer", to: "2026-11-01", days: 24, late: true });
    expect(rows.find((r) => r.key === "ENQ-10003-25-26")?.status).toBe("Lost");
  });
  it("marks a tender late once its due date passes unbid", () => {
    const t = buildClocks(input, limits({}), "2026-12-10").find((r) => r.key === "GEM/2026/B/9000002")!;
    expect(t.status).toBe("Late");
    expect(t.why).toMatch(/Due date/);
  });
  it("summarises median and 90th percentile per month and person", () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
    expect(percentile([], 50)).toBeNull();
    const s = responseSummary(buildClocks(input, limits({}), "2026-12-10"), "enqToQuote", "person");
    expect(s.find((x) => x.group === "AKASH")).toMatchObject({ closed: 1, median: 5, p90: 5 });
  });
});

describe("accountability", () => {
  const { items } = buildChain(input);
  it("finds the holder from data, and 'no one' when none", () => {
    const { items: held } = accountability(items, limits({}), new Map(), "2026-12-10");
    expect(held.find((h) => h.key === "QT:LQ26Y-00749/2")).toMatchObject({ holder: "SUMIT", function: "Marketing", ball: "Customer" });
    expect(held.find((h) => h.key === "TM:TM26Y-00012")).toMatchObject({ holder: null, position: "APS", function: "Tender cell" });
    expect(held.find((h) => h.key === "SC:S426Y-00200/1")).toMatchObject({ holder: "ANISH", function: "Sales" });
    expect(held.some((h) => h.key === "TM:TM26Y-00011")).toBe(false); // lost: not open
  });
  it("climbs owner → backup → HOD → MD by multiples of the standard time", () => {
    expect(escalationOf(4, null)).toBe(NO_LIMIT);
    expect(escalationOf(2, 3)).toBe("On time");
    expect(escalationOf(3, 3)).toBe("Owner");
    expect(escalationOf(9, 3)).toBe("HOD");
    expect(escalationOf(40, 3)).toBe("MD");
  });
  it("records cross-functional and cross-positional handoffs, and summarises per person", () => {
    const { items: held, handoffs } = accountability(items, limits({ 0: 5 }), new Map(), "2026-12-10");
    expect(handoffs.find((h) => h.key === "TM:TM26Y-00012")).toMatchObject({ kind: "position", toPosition: "APS", crossPositional: true, crossFunctional: false });
    expect(handoffs.find((h) => h.key === "QT:LQ26Y-00749/2")).toMatchObject({ kind: "function", toFunction: "Customer", ball: "Customer" });
    expect(summarise(held, "person").find((p) => p.name === "No one holds this")?.held).toBeGreaterThan(0);
    expect(approvalsStuck(items, "2026-12-10").find((a) => a.level === "APS")?.count).toBe(1);
  });
});

describe("Order P&L", () => {
  const { items } = buildChain(input);
  const base: ProfitInput = {
    fy: "2026-27",
    bills: [
      { billNo: "B1", billDate: "2026-11-20", contractNo: "S426Y-00136", itemCode: "FG1", um: "KM", qty: 2, amount: 200_000, freightRate: 1000 },
      { billNo: "B0", billDate: "2026-03-30", contractNo: "S426Y-00136", itemCode: "FG1", um: "KM", qty: 1, amount: 100_000, freightRate: null }, // last FY
    ],
    fifo: [{ prodOrder: "P726Y-00300", contractNo: "S426Y-00136", fgItemCode: "FG1", fgQty: 5, full: 300_000, unpriced: [], stages: [{ stage: "ARMOURING", sfgCode: "FG1", perUnit: 1, status: "Fixed" }] }],
    prodOrders: input.prodOrders!,
    mcs: input.mcs!,
    items,
    plans: [{ contractNo: "S426Y-00136", itemCode: "FG1", todayRateCost: 50_000, workingRateCost: null, todayVaPct: 100, workingVaPct: null }],
    boms: [],
    bomLines: [],
    rates: [],
    quoted: [],
  };

  it("takes the FY's bills, FIFO RM cost per km, freight, and the quoted margin from VA %", () => {
    const [l] = profitLines(base);
    expect(l).toMatchObject({ revenue: 200_000, rmCost: 120_000, freight: 2000, coveragePct: 100, margin: 78_000, marginPct: 39, quotedMarginPct: 50, rmMethod: "FIFO stage cost" });
    expect(l.sources.some((s) => s.kind === "bill" && s.ref === "B1")).toBe(true);
    expect(l.sources.some((s) => s.ref === "B0")).toBe(false);
  });

  it("falls back to the BOM at the bill date's RM rates; a material without a rate leaves the cost incomplete", () => {
    const noFifo = { ...base, fifo: [], boms: [{ contractNo: "S426Y-00136", itemCode: "FG1", bomId: "BOM1" }], bomLines: [{ bomId: "BOM1", materialCode: "AL", material: "Al rod", qty: 300 }, { bomId: "BOM1", materialCode: "XL", material: "XLPE", qty: 100 }] };
    const priced = profitLines({ ...noFifo, rates: [{ itemCode: "AL", fromDate: "2026-10-01", toDate: "2026-11-30", rate: 250 }, { itemCode: "AL", fromDate: "2026-12-01", toDate: null, rate: 400 }, { itemCode: "XL", fromDate: "2026-01-01", toDate: null, rate: 100 }] })[0];
    expect(priced).toMatchObject({ rmCost: 170_000, rmMethod: "RM cost at bill-date rates", coveragePct: 100 }); // (300×250 + 100×100) × 2 km
    const partial = profitLines({ ...noFifo, rates: [{ itemCode: "AL", fromDate: "2026-10-01", toDate: null, rate: 250 }] })[0];
    expect(partial).toMatchObject({ rmCost: null, coveragePct: 0, margin: null });
    expect(profitRows([partial], "contract", 10)[0].status).toBe("Cost incomplete");
  });

  it("judges against the MD's threshold only when it is set", () => {
    const lines = profitLines(base);
    expect(profitRows(lines, "party", null)[0].status).toBe(THRESHOLD_NOT_SET);
    expect(profitRows(lines, "contract", 30)[0]).toMatchObject({ status: "Enough profit", enough: true });
    expect(profitRows(lines, "contract", 45)[0]).toMatchObject({ status: "Below threshold", enough: false });
    expect(profitRows(lines, "tender", null)[0].label).toBe("GEM/2026/B/8128109");
  });

  it("firm line: sale value from the bill's material amount, no PV", () => {
    const [l] = profitLines({
      ...base,
      bills: [{ ...base.bills[0], rate: 100_000, materialAmt: 190_000 }],
      terms: [{ contractNo: "S426Y-00136", itemCode: "FG1", rateType: "FIRM", pvType: null, contractRate: 100_000 }],
    });
    expect(l).toMatchObject({ basis: "Firm", pvBilled: null, pvBasis: "Firm – no PV", revenue: 190_000 });
  });

  it("variable line: PV billed = (bill rate − contract rate) × qty; nothing above the base = PV pending, not 0", () => {
    const terms = [{ contractNo: "S426Y-00136", itemCode: "FG1", rateType: "VARIABLE", pvType: "PVD", contractRate: 100_000 }];
    const billed = profitLines({ ...base, bills: [{ ...base.bills[0], rate: 104_000, materialAmt: 208_000 }], terms })[0];
    expect(billed).toMatchObject({ pvBilled: 8000, pvBasis: "Bill rate − contract rate", revenue: 208_000 });
    expect(billed.basis).toMatch(/^Variable · PVD/);
    const pending = profitLines({ ...base, bills: [{ ...base.bills[0], rate: 100_000 }], terms })[0];
    expect(pending).toMatchObject({ pvBilled: null, pvBasis: "PV pending" });
    const estimated = profitLines({ ...base, bills: [{ ...base.bills[0], rate: null }], terms, plans: [{ ...base.plans[0], saleRateIncPv: 103_000 }] })[0];
    expect(estimated).toMatchObject({ pvBilled: 6000, pvBasis: "Power BI SALE RATE INC PV (estimate, not billed)", revenue: 206_000 });
  });

  it("knows the financial year, units and rates in force", () => {
    expect(fyRange("2026-27")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(fyOf("2027-03-31")).toBe("2026-27");
    expect(fyOf("2026-04-01")).toBe("2026-27");
    expect(kmFactor("MTR")).toBe(0.001);
    expect(kmFactor("NOS")).toBeNull();
    expect(rateOn([{ itemCode: "A", fromDate: "2026-01-01", toDate: null, rate: 1 }, { itemCode: "A", fromDate: "2026-06-01", toDate: null, rate: 2 }], "2026-05-31")?.rate).toBe(1);
    expect(bomCostOn([{ bomId: "B", materialCode: "A", material: "A", qty: 2 }], new Map([["A", [{ itemCode: "A", fromDate: "2026-01-01", toDate: null, rate: 3 }]]]), "2026-02-01").perUnit).toBe(6);
  });
});
