import { describe, expect, it, vi } from "vitest";
import { biddersOf, changesFor, findOnGem, gemInstant, gemNumber, gemSite, resultOf, resultPath, stageOf, type GemDoc, type GemList, type OurRow } from "../../lib/tender-desk/gem-results.ts";
import { gemResultsStep, readAt, stamped } from "../../lib/tender-desk/gem-results-run.ts";

// Shapes as GeM gave them on 26-Dec-26 (its list answer and its result pages); the companies are made up, except our own name.
const doc = (no: string, o: Record<string, unknown> = {}): GemDoc => ({ b_id: [Number(no)], b_bid_number: [`GEM/2026/B/${no}`], b_status: [1], b_buyer_status: [0], b_eval_type: [0], ba_is_single_packet: [0], ...o });
const auction = (id: number, parent: string, o: Record<string, unknown> = {}): GemDoc => ({ b_id: [id], b_bid_number: [`GEM/2026/R/${id}`], b_bid_number_parent: [`GEM/2026/B/${parent}`], b_buyer_status: [0], ra_b_buyer_status: [2], b_eval_type: [0], ba_is_single_packet: [0], ...o });
const table = (head: string[], rows: string[][]) => `<table class="table"><thead><tr>${head.map((h) => `<th width="5%">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const US = `<span style="font-size:12px;"> LASER POWER & INFRA LIMITED</span>&nbsp;&nbsp;<span style="display:none">Under PMA</span>`;
const rs = (p: string) => `<span class="rupee">\`</span> <span class="bid_price"> ${p}</span>`;
const SINGLE = table(["S.No.", "Seller Name", "Offered Item", "Total Price", "Rank", "Status"], [
  ["1", "ALPHA CABLES PRIVATE LIMITED( MSE Social Category:General ) Under PMA", "XLPE Cable", rs("7270200.00"), "<strong>L1</strong>", "Disqualified"],
  ["2", "BETA CABLES PRIVATE LIMITED(MSE,MII)( MSE Social Category:General ) Under PMA", "XLPE Cable", rs("7880040.00"), "<strong>L2</strong>", "Qualified"],
  ["3", "GAMMA (INDIA) PRIVATE LIMITED Under PMA", "XLPE Cable", rs("8043588.00"), "<strong>L3</strong>", "Not Evaluated"],
  ["4", US, "XLPE Cable", rs("8251740.00"), "<strong>L4</strong>", "Not Evaluated"],
]);
const TECH_HEAD = ["S.No.", "Seller Name", "Offered Item", "Participated On", "MSE/MII Status", "Status"];
const tech = (status: string) => table(TECH_HEAD, [["1", "DELTA (INDIA) LIMITED", "-", "12-08-2026", "MII", "Qualified"], ["2", US, "-", "12-08-2026", "MII", status]]);
const price = (rows: string[][]) => table(["S.No.", "Seller Name", "Offered Item", "Total Price", "Rank"], rows);
const row = (o: Partial<OurRow> = {}): OurRow => ({ currentStatus: "FINANCIAL EVALUATION", deadline: null, ourRank: null, ourValue: null, nameOfRank1: null, valueOfRank1: null, nameOfRank2: null, valueOfRank2: null, ...o });

describe("stage", () => {
  it("follows the buyer's status, and the auction's once there is one", () => {
    expect([0, 1, 2, 3].map((s) => stageOf(doc("1", { b_buyer_status: [s] }), null))).toEqual(["not_evaluated", "technical", "financial", "awarded"]);
    expect(stageOf(doc("1", { b_buyer_status: [2] }), auction(9, "1", { b_buyer_status: [3] }))).toBe("awarded");
    expect(stageOf(doc("1", { b_buyer_status: [2] }), auction(9, "1"))).toBe("financial"); // never back to "not evaluated"
  });
  it("counts the schedules of an item-wise bid", () => {
    const s = (...st: number[]) => st.map((bs_status, i) => ({ bs_title: `S${i}`, bs_status }));
    const bid = (...st: number[]) => doc("1", { b_eval_type: [1], b_buyer_status: [2], bid_schedule: s(...st) });
    expect([stageOf(bid(2, 2), null), stageOf(bid(2, 1), null), stageOf(bid(1, 1), null)]).toEqual(["awarded", "partly_awarded", "financial"]);
    expect(resultPath(bid(2, 2), null)).toBeNull();
  });
});

describe("result page", () => {
  it("L1 is the lowest qualified bidder, not a disqualified one", () => {
    const r = resultOf([SINGLE]);
    expect(r.l1).toMatchObject({ name: "BETA CABLES PRIVATE LIMITED", price: "7880040.00", rank: 2 });
    expect(r.l2).toBeNull(); // the third was never evaluated
    expect(r.us).toMatchObject({ rank: 4, price: "8251740.00" });
    expect(biddersOf(SINGLE)[0][2].name).toBe("GAMMA (INDIA) PRIVATE LIMITED");
  });
  it("technical and price tables: disqualified in the first, prices in the second", () => {
    const r = resultOf([tech("Disqualified") + price([["1", "DELTA (INDIA) LIMITED(MSE)", "x", rs("100.00 (Bid Price)"), "L1"]])]);
    expect(r).toMatchObject({ disqualified: true, listed: true, us: null, l1: { name: "DELTA (INDIA) LIMITED", price: "100.00" } });
  });
  it("hidden names, two price tables or no table give no L1", () => {
    const one = price([["1", "A LTD", "x", rs("5"), "L1"]]);
    for (const p of [price([["1", "**********", "x", rs("5"), "L1"]]), one + one, "<p>nothing</p>"]) expect(resultOf([p]).l1).toBeNull();
  });
});

describe("what is written", () => {
  it("an award fills blank cells, closes the tender and works out the difference", () => {
    const { data, note } = changesFor(row(), { stage: "awarded", end: null, result: resultOf([SINGLE]) });
    expect(data).toEqual({ currentStatus: "AWARDED", tenderUpdateStatus: "CLOSED", nameOfRank1: "BETA CABLES PRIVATE LIMITED", valueOfRank1: "7880040.00", ourRank: "4", ourValue: "8251740.00", diffPercentFromL1: 0.047170, differenceBetweenRank1: "4.72%", diffPercentFromL2: null, differenceBetweenRank2: null });
    expect(note).toBe("GeM: awarded, lowest qualified BETA CABLES PRIVATE LIMITED, we were L4");
  });
  it("never overwrites what a person typed, nor puts GeM's price beside a name they typed", () => {
    const { data } = changesFor(row({ nameOfRank1: "SOMEONE", ourRank: "7", ourValue: "8000000" }), { stage: "awarded", end: null, result: resultOf([SINGLE]) });
    expect(data).toEqual({ currentStatus: "AWARDED", tenderUpdateStatus: "CLOSED" });
  });
  it("status never moves back, and a partial award stays under evaluation", () => {
    const at = (stage: "technical" | "not_evaluated" | "partly_awarded" | "cancelled", currentStatus: string | null) => changesFor(row({ currentStatus }), { stage, end: null, result: null }).data;
    expect([at("technical", "FINANCIAL EVALUATION"), at("not_evaluated", "TECHNICAL BID OPENED"), at("partly_awarded", "FINANCIAL EVALUATION")]).toEqual([{}, {}, {}]);
    expect([at("technical", null), at("cancelled", "FINANCIAL EVALUATION")]).toEqual([{ currentStatus: "TECHNICAL BID OPENED" }, { currentStatus: "TENDER CANCELLED" }]);
  });
  it("a bid still open moves the deadline later only; GeM's time is Indian time", () => {
    const end = gemInstant("2026-12-28T11:00:00Z")!;
    expect(end.toISOString()).toBe("2026-12-28T05:30:00.000Z");
    const old = new Date("2026-11-26T05:30:00Z");
    expect(changesFor(row({ deadline: old }), { stage: "ongoing", end, result: null }).data).toEqual({ deadline: end, previousDeadline: old });
    expect(changesFor(row({ deadline: new Date("2027-01-01T00:00:00Z") }), { stage: "ongoing", end, result: null }).data).toEqual({});
  });
});

describe("finding a tender", () => {
  const site = (lists: Partial<Record<GemList, GemDoc[]>>) => ({ search: vi.fn(async (_: string, l: GemList) => lists[l] ?? []), page: vi.fn(async () => tech("Qualified")) });
  it("takes the same number only, and reads pages only for an award", async () => {
    expect(await findOnGem(site({ bidrastatus: [doc("12", { b_buyer_status: [3] })] }), "GEM/2026/B/1")).toBeNull();
    const s = site({ bidrastatus: [auction(9, "1", { b_buyer_status: [3] }), doc("1", { b_buyer_status: [2] })] });
    expect((await findOnGem(s, "GEM/2026/B/1"))?.stage).toBe("awarded");
    expect(s.page.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["/bidding/bid/getBidResultView/9", "/bidding/bid/getBidResultView/1"]);
    const f = site({ bidrastatus: [doc("1", { b_buyer_status: [2] })] });
    await findOnGem(f, "GEM/2026/B/1");
    expect(f.page).not.toHaveBeenCalled();
  });
  it("an item-wise award reads no page and does not say we are missing", async () => {
    const s = site({ bidrastatus: [doc("1", { b_eval_type: [3], bid_schedule: [{ bs_title: "A", bs_status: 2 }] })] });
    const found = (await findOnGem(s, "GEM/2026/B/1"))!;
    expect(s.page).not.toHaveBeenCalled();
    expect(changesFor(row(), found)).toEqual({ data: { currentStatus: "AWARDED", tenderUpdateStatus: "CLOSED" }, note: "GeM: awarded item by item, names and prices not shown by GeM" });
  });
  it("looks among the cancelled, then the open bids", async () => {
    expect((await findOnGem(site({ cancelled: [doc("1")] }), "GEM/2026/B/1"))?.stage).toBe("cancelled");
    expect(await findOnGem(site({ ongoing_bids: [doc("1", { final_end_date_sort: ["2027-01-02T13:00:00Z"] })] }), "GEM/2026/B/1")).toMatchObject({ stage: "ongoing", end: new Date("2027-01-02T07:30:00Z") });
  });
  it("knows a GeM number", () => {
    expect([gemNumber(" gem/2026/b/123 "), gemNumber("GEM_2026_B_123"), gemNumber("GEM/2026/B/123/CORR")]).toEqual(["GEM/2026/B/123", null, null]);
  });
});

describe("GeM's site", () => {
  const answer = (search: () => Response) => vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/all-bids") ? new Response(`'csrf_bd_gem_nk': 'abc123'`, { headers: { "set-cookie": "s=1; path=/" } }) : search())) as unknown as typeof fetch;
  it("opens the list once, sends its token and cookie; 'no data' is an empty list", async () => {
    const get = answer(() => Response.json({ code: 404, message: "No data found" }, { status: 404 }));
    const s = gemSite({ pauseMs: 0, get });
    expect([await s.search("GEM/2026/B/1", "cancelled"), await s.search("GEM/2026/B/1", "ongoing_bids")]).toEqual([[], []]);
    const calls = (get as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[1][1].headers.cookie).toBe("s=1");
    expect(calls[1][1].body).toContain("csrf_bd_gem_nk=abc123");
  });
  it("anything else is an error, never 'not found'", async () => {
    await expect(gemSite({ pauseMs: 0, get: answer(() => new Response("blocked", { status: 403 })) }).search("GEM/2026/B/1", "cancelled")).rejects.toThrow("GeM's search did not answer (403)");
    await expect(gemSite({ pauseMs: 0, get: (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch }).search("x", "cancelled")).rejects.toThrow("GeM's list page did not open (403)");
  });
});

describe("the run", () => {
  const now = new Date("2026-12-26T11:00:00Z");
  const base = { docketNo: null, resultAutomationStatus: null, ...row() };
  const fake = (rows: Record<string, unknown>[]) => {
    const updateMany = vi.fn(async (_: { where: Record<string, unknown>; data: Record<string, unknown> }) => ({ count: 1 }));
    const create = vi.fn(async (_: unknown) => ({}));
    const tx = { tenderMerged: { updateMany }, activityLog: { create } };
    return { db: { tenderMerged: { findMany: async () => rows }, $transaction: async (f: (t: typeof tx) => unknown) => f(tx) } as never, updateMany, create };
  };
  const awarded = { search: async (ref: string) => [doc(ref.split("/")[3], { b_buyer_status: [3], ba_is_single_packet: [1] })], page: async () => SINGLE };
  it("skips a tender read today and a number that is not GeM's; logs what it changed", async () => {
    const f = fake([{ id: 1, referenceNo: "GEM/2026/B/1", ...base }, { id: 2, referenceNo: "GEM/2026/B/2", ...base, resultAutomationStatus: stamped(new Date("2026-12-26T01:00:00Z"), "GeM: financial evaluation") }, { id: 3, referenceNo: "GEM_2026_B_3", ...base }]);
    const r = await gemResultsStep(f.db, awarded, { now });
    expect(r).toMatchObject({ toRead: 1, read: 1, changed: 1, waiting: 0, stopped: null });
    expect(f.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 1, currentStatus: "FINANCIAL EVALUATION", ourRank: null }, data: { currentStatus: "AWARDED" } });
    expect(readAt(f.updateMany.mock.calls[1][0].data.resultAutomationStatus as string)).toBe(now.getTime());
    expect(f.create).toHaveBeenCalledOnce();
  });
  it("a preview writes nothing; a refusal by GeM stops the run", async () => {
    const f = fake([{ id: 1, referenceNo: "GEM/2026/B/1", ...base }]);
    expect((await gemResultsStep(f.db, awarded, { now, dryRun: true })).changed).toBe(1);
    const r = await gemResultsStep(f.db, gemSite({ pauseMs: 0, get: (async () => new Response("", { status: 403 })) as unknown as typeof fetch }), { now });
    expect(r).toMatchObject({ read: 0, waiting: 1, stopped: "GeM's list page did not open (403)" });
    expect(f.updateMany).not.toHaveBeenCalled();
  });
});
