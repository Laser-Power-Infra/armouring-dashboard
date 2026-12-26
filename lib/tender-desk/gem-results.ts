// GeM results on the tender desk (MD, 26-Dec-26: "the whole process of updating the results, automatic and live").
// Reads the public status and result pages of GeM (bidplus.gem.gov.in, no sign-in) for the GeM tenders we participated in
// and says what changes on our row. Pure, except GemSite; the job is in gem-results-run.ts.
//   Status moves only forward: not evaluated, technical bid opened, financial evaluation, awarded. A tender a person marked
//   awarded, cancelled or disqualified is not read at all.
//   L1, L2, our rank and our value are filled only once GeM shows the award, and only where our cell is blank: what a person
//   typed is never overwritten. "L1" here is the lowest QUALIFIED bidder (GeM's own L1 can be a disqualified one).
//   An item-wise award (several schedules) hides the bidders' names, and a partial award is not the end: neither gives an L1.
//   The deadline moves only later (deadlineShift), while GeM still takes bids.
import { calcDiffDecimal, calcDiffString } from "../tenderexec/diffCalculator.ts";
import { deadlineShift } from "../tenderexec/deadline-shift.ts";

export const GEM = "https://bidplus.gem.gov.in";
/** Shown as who did it in the activity log. */
export const GEM_ACTOR = "GeM results";
/** The statuses still waiting for a result; only these tenders are read. */
export const PENDING_STATUS = ["NOT EVALUATED", "TECHNICAL BID OPENED", "FINANCIAL EVALUATION"] as const;

/** One record of GeM's search answer: every field is a list of one. */
export type GemDoc = Record<string, unknown>;
export type GemList = "bidrastatus" | "cancelled" | "ongoing_bids";
export type GemStage = "ongoing" | "not_evaluated" | "technical" | "financial" | "partly_awarded" | "awarded" | "cancelled";

const first = (d: GemDoc, key: string): unknown => (Array.isArray(d[key]) ? (d[key] as unknown[])[0] : d[key]);
const num = (d: GemDoc, key: string) => Number(first(d, key) ?? 0) || 0;
const text = (v: unknown) => String(v ?? "").trim();

/** "GEM/2026/B/1234567" out of a reference as typed; null = not a GeM bid number, so it cannot be looked up. */
export const gemNumber = (ref: string): string | null => /^\s*(GEM\/\d{4}\/B\/\d+)\s*$/i.exec(ref)?.[1].toUpperCase() ?? null;

/** The bid itself and its reverse auction among the records found: the number must be the same, not only contained. */
export function pickDocs(docs: GemDoc[], ref: string): { bid: GemDoc | null; ra: GemDoc | null } {
  const same = (key: string) => (d: GemDoc) => text(first(d, key)).toUpperCase() === ref;
  return { bid: docs.find(same("b_bid_number")) ?? null, ra: docs.find(same("b_bid_number_parent")) ?? null };
}

/** How far the evaluation is, as GeM's own list page works it out (bid, reverse auction and the schedules of an item-wise bid). */
export function stageOf(bid: GemDoc | null, ra: GemDoc | null): GemStage {
  const both = [bid, ra].filter((d): d is GemDoc => !!d);
  if (both.some((d) => num(d, "b_eval_type") > 0)) {
    const awarded = new Map<string, boolean>();
    for (const d of both)
      for (const key of ["parent_bid_schedule", "bid_schedule"])
        for (const s of Array.isArray(d[key]) ? (d[key] as { bs_title?: unknown; bs_status?: unknown }[]) : []) {
          const title = text(s?.bs_title);
          awarded.set(title, !!awarded.get(title) || Number(s?.bs_status) === 2);
        }
    const n = [...awarded.values()].filter(Boolean).length;
    if (n > 0) return n === awarded.size ? "awarded" : "partly_awarded";
  }
  // After a reverse auction the bid's own record stays at "financial"; the award is on the auction's.
  const far = Math.max(0, ...both.map((d) => num(d, "b_buyer_status")));
  return far >= 3 ? "awarded" : far === 2 ? "financial" : far === 1 ? "technical" : "not_evaluated";
}

/** The public page that lists the bidders with price and rank; null for an item-wise bid (its names are hidden). */
export function resultPath(bid: GemDoc | null, ra: GemDoc | null): string | null {
  const d = ra ?? bid;
  if (!d || num(d, "b_eval_type") > 0) return null;
  const id = text(first(d, "b_id"));
  if (!/^\d+$/.test(id)) return null;
  return `/bidding/bid/${num(d, "ba_is_single_packet") === 1 ? "getSinglePacketResultView" : "getBidResultView"}/${id}`;
}
/** Where our own technical result stands: with a reverse auction the bid's page, else the same page as the prices. */
export const technicalPath = (bid: GemDoc | null, ra: GemDoc | null) => (ra && bid ? resultPath(bid, null) : null);

const ENTITY: Record<string, string> = { amp: "&", nbsp: " ", lt: "<", gt: ">", quot: '"', "#39": "'", "#039": "'" };
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|nbsp|lt|gt|quot|#0?39);/g, (_, e: string) => ENTITY[e])
    .replace(/\s+/g, " ")
    .trim();
/** Every table of a page as rows of plain cells. */
export const tablesOf = (html: string): string[][][] =>
  (html.replace(/<!--[\s\S]*?-->/g, "").match(/<table[\s\S]*?<\/table>/gi) ?? []).map((t) =>
    t.split(/<tr\b/i).slice(1).map((r) => [...r.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => plain(c[1]))).filter((r) => r.length > 0),
  );

export type Bidder = { name: string; price: string | null; rank: number | null; status: string };
const isUs = (name: string) => /^laser\s+power\s*(&|and)\s*infra/i.test(name);
/** "CURRENCY CABLES PRIVATE LIMITED(MSE,MII)( MSE Social Category:General ) Under PMA" -> the company alone. */
const company = (s: string) => s.replace(/\s*(\(\s*(MSE|MII)\b.*|Under PMA.*)$/i, "").trim();

/** The bidders of each table that has a "Seller Name" column. */
export const biddersOf = (html: string): Bidder[][] =>
  tablesOf(html).flatMap((rows) => {
    const head = rows[0]?.map((h) => h.toLowerCase()) ?? [];
    const at = (word: string) => head.findIndex((h) => h === word);
    const [name, price, rank, status] = [at("seller name"), at("total price"), at("rank"), at("status")];
    if (name < 0) return [];
    return [
      rows.slice(1).filter((r) => r[name]).map((r): Bidder => {
        const p = (price < 0 ? "" : (/\d[\d,]*(?:\.\d+)?/.exec(r[price] ?? "")?.[0] ?? "")).replace(/,/g, "");
        const k = rank < 0 ? null : /^L\s*(\d+)/i.exec(r[rank] ?? "");
        return { name: company(r[name]), price: Number(p) > 0 ? p : null, rank: k ? Number(k[1]) : null, status: status < 0 ? "" : (r[status] ?? "") };
      }),
    ];
  });

export type Result = { l1: Bidder | null; l2: Bidder | null; us: Bidder | null; disqualified: boolean; listed: boolean };

/**
 * The outcome from the result pages. A price table counts only when there is exactly one, so two schedules are never mixed.
 * `listed`: our name is among the bidders; false is said in the note, since our row says we participated.
 */
export function resultOf(pages: string[]): Result {
  const tables = pages.flatMap(biddersOf);
  const priced = tables.filter((t) => t.some((b) => b.price && b.rank));
  const ours = tables.flat().filter((b) => isUs(b.name));
  const disqualified = ours.some((b) => /^disqualified/i.test(b.status));
  const none = { l1: null, l2: null, us: null, disqualified, listed: ours.length > 0 };
  if (priced.length !== 1 || priced[0].some((b) => /^\*+$/.test(b.name))) return none;
  // With a status column only "Qualified" can win; a price table without one lists the qualified bidders only.
  const withStatus = priced[0].some((b) => b.status);
  const ok = priced[0].filter((b) => b.price && b.rank && (!withStatus || /^qualified/i.test(b.status))).sort((a, b) => a.rank! - b.rank!);
  return { ...none, l1: ok[0] ?? null, l2: ok[1] ?? null, us: priced[0].find((b) => isUs(b.name)) ?? null };
}

/** GeM writes Indian time with a "Z" behind it. */
export function gemInstant(v: unknown): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/.exec(text(v));
  return m ? new Date(`${m[1]}+05:30`) : null;
}

export type OurRow = {
  currentStatus: string | null; deadline: Date | null; ourRank: string | null; ourValue: string | null;
  nameOfRank1: string | null; valueOfRank1: string | null; nameOfRank2: string | null; valueOfRank2: string | null;
};
export type Found = { stage: GemStage; end: Date | null; result: Result | null };

const STATUS: Partial<Record<GemStage, string>> = { technical: "TECHNICAL BID OPENED", financial: "FINANCIAL EVALUATION", partly_awarded: "FINANCIAL EVALUATION", awarded: "AWARDED", cancelled: "TENDER CANCELLED" };
const ORDER = ["NOT EVALUATED", "TECHNICAL BID OPENED", "FINANCIAL EVALUATION", "AWARDED", "TENDER CANCELLED"];
const LABEL: Record<GemStage, string> = { ongoing: "still open for bids", not_evaluated: "not evaluated", technical: "technical evaluation", financial: "financial evaluation", partly_awarded: "partly awarded", awarded: "awarded", cancelled: "cancelled" };
const blank = (v: string | null) => ["", "-", "–"].includes(text(v));

/** What is written on our row, and the same in words. An empty `data` = nothing to change. */
export function changesFor(row: OurRow, f: Found): { data: Record<string, string | number | Date | null>; note: string } {
  const data: Record<string, string | number | Date | null> = {};
  const next = STATUS[f.stage];
  if (next && ORDER.indexOf(next) > ORDER.indexOf(text(row.currentStatus) || "NOT EVALUATED")) data.currentStatus = next;
  if (data.currentStatus === "AWARDED") data.tenderUpdateStatus = "CLOSED"; // as when a person sets it (updateTenderMergedStringField)
  if (f.stage === "ongoing") Object.assign(data, deadlineShift(row.deadline, f.end) ?? {});
  let note = `GeM: ${LABEL[f.stage]}`;
  const r = f.result;
  if (f.stage === "awarded" && r) {
    const fill = (key: keyof OurRow, v: string | null | undefined) => {
      if (v && blank(row[key] as string | null)) data[key] = v;
    };
    // A name and its price go together: never GeM's price beside another name a person typed.
    if (blank(row.nameOfRank1) && blank(row.valueOfRank1)) {
      fill("nameOfRank1", r.l1?.name);
      fill("valueOfRank1", r.l1?.price);
    }
    if (blank(row.nameOfRank2) && blank(row.valueOfRank2)) {
      fill("nameOfRank2", r.l2?.name);
      fill("valueOfRank2", r.l2?.price);
    }
    fill("ourRank", r.disqualified ? "Disqualified" : r.us?.rank ? String(r.us.rank) : null);
    fill("ourValue", r.us?.price);
    const now = (key: "ourValue" | "valueOfRank1" | "valueOfRank2") => (data[key] as string | undefined) ?? row[key];
    if (data.ourValue || data.valueOfRank1) Object.assign(data, { diffPercentFromL1: calcDiffDecimal(now("ourValue"), now("valueOfRank1")), differenceBetweenRank1: calcDiffString(now("ourValue"), now("valueOfRank1")) });
    if (data.ourValue || data.valueOfRank2) Object.assign(data, { diffPercentFromL2: calcDiffDecimal(now("ourValue"), now("valueOfRank2")), differenceBetweenRank2: calcDiffString(now("ourValue"), now("valueOfRank2")) });
    note += r.l1 ? `, lowest qualified ${r.l1.name}` : ", names or prices not shown by GeM";
    note += r.disqualified ? ", we were disqualified" : r.us?.rank ? `, we were L${r.us.rank}` : "";
    if (!r.listed) note += ", our name is not in GeM's list of bidders";
  } else if (f.stage === "awarded") note += " item by item, names and prices not shown by GeM";
  return { data, note };
}

export type GemReader = { search: (ref: string, list: GemList) => Promise<GemDoc[]>; page: (path: string) => Promise<string> };

/** One tender on GeM; null when none of its three lists has the number. */
export async function findOnGem(site: GemReader, ref: string): Promise<Found | null> {
  const { bid, ra } = pickDocs(await site.search(ref, "bidrastatus"), ref);
  if (bid || ra) {
    const stage = stageOf(bid, ra);
    const paths = stage === "awarded" ? [resultPath(bid, ra), technicalPath(bid, ra)].filter((p): p is string => !!p) : [];
    const pages: string[] = [];
    for (const p of paths) pages.push(await site.page(p));
    return { stage, end: null, result: pages.length ? resultOf(pages) : null }; // no page for an item-wise bid: its bidders are hidden
  }
  if (pickDocs(await site.search(ref, "cancelled"), ref).bid) return { stage: "cancelled", end: null, result: null };
  const open = pickDocs(await site.search(ref, "ongoing_bids"), ref).bid;
  return open ? { stage: "ongoing", end: gemInstant(first(open, "final_end_date_sort")), result: null } : null;
}

/** GeM did not answer as its page does (refused, down, or the page changed): the run stops, nothing is guessed. */
export class GemError extends Error {}

/** GeM's public list page, asked as a visitor's browser asks it: the page first (its cookie and form token), then the search. */
export function gemSite(o: { pauseMs?: number; get?: typeof fetch } = {}): GemReader {
  const get = o.get ?? fetch;
  let session: { cookie: string; token: string } | null = null;
  const ask = async (path: string, init: RequestInit = {}) => {
    await new Promise((r) => setTimeout(r, o.pauseMs ?? 1000)); // one request a second at most: a public site
    let res: Response;
    try {
      res = await get(`${GEM}${path}`, { ...init, signal: AbortSignal.timeout(30_000), cache: "no-store" });
    } catch (e) {
      throw new GemError(`GeM could not be reached (${e instanceof Error ? e.name : "no answer"})`);
    }
    return res;
  };
  const open = async () => {
    const res = await ask("/all-bids");
    const token = res.ok ? /csrf_bd_gem_nk'\s*:\s*'([a-f0-9]+)'/.exec(await res.text())?.[1] : undefined;
    if (!token) throw new GemError(`GeM's list page did not open (${res.status})`);
    return { token, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
  return {
    async search(ref, list) {
      session ??= await open();
      const payload = { param: { searchBid: ref, searchType: "fullText" }, filter: { bidStatusType: list, byType: "all", highBidValue: "", byEndDate: { from: "", to: "" }, sort: "Bid-End-Date-Latest" } };
      const res = await ask("/all-bids-data", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest", cookie: session.cookie },
        body: new URLSearchParams({ payload: JSON.stringify(payload), csrf_bd_gem_nk: session.token }).toString(),
      });
      const body = (await res.json().catch(() => null)) as { code?: number; response?: { response?: { docs?: GemDoc[] } } } | null;
      if (body?.code === 404) return []; // GeM's answer for "no bid found"
      const docs = body?.response?.response?.docs;
      if (body?.code !== 200 || !Array.isArray(docs)) throw new GemError(`GeM's search did not answer (${res.status})`);
      return docs;
    },
    async page(path) {
      session ??= await open();
      const res = await ask(path, { headers: { cookie: session.cookie } });
      if (!res.ok) throw new GemError(`GeM's result page did not open (${res.status})`);
      return res.text();
    },
  };
}
