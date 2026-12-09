// Business Flow store: upsert by key, change log, gone rows kept, a failed read keeps the last copy (in-memory fake db).
import { describe, expect, it } from "vitest";
import type { PrismaClient } from "../../lib/generated/prisma/client.ts";
import { canon, diffRow, mailKeyOf, senderOf, storeSource } from "../../lib/flow/store.ts";
import type { EnquiryRow, TenderRow } from "../../lib/flow/types.ts";

type Rec = Record<string, unknown>;
const match = (r: Rec, where: Rec): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (k === "OR") return (v as Rec[]).some((w) => match(r, w));
    if (v && typeof v === "object" && "in" in (v as Rec)) return ((v as { in: unknown[] }).in).includes(r[k]);
    return r[k] === v;
  });

/** Just enough of PrismaClient for lib/flow/store.ts. */
function fakeDb() {
  const tables: Record<string, Rec[]> = { flowEnquiry: [], flowTender: [], flowMailTrail: [], flowChangeLog: [], flowSyncRun: [] };
  const plain = (v: unknown) => (v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).length === 0 ? null : v); // DbNull → null
  const delegate = (name: string) => ({
    findMany: async () => tables[name].map((r) => ({ ...r })),
    createMany: async ({ data }: { data: Rec[] }) => {
      for (const d of data) tables[name].push({ goneAt: null, changedAt: null, inErp: false, inDashboard: false, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, plain(v)])) });
    },
    deleteMany: async ({ where }: { where: Rec }) => {
      tables[name] = tables[name].filter((r) => !match(r, where));
    },
    updateMany: async ({ where, data }: { where: Rec; data: Rec }) => {
      for (const r of tables[name]) if (match(r, where)) Object.assign(r, data);
    },
  });
  let id = 0;
  const client = {
    flowEnquiry: delegate("flowEnquiry"),
    flowTender: delegate("flowTender"),
    flowMailTrail: delegate("flowMailTrail"),
    flowChangeLog: delegate("flowChangeLog"),
    flowSyncRun: {
      create: async ({ data }: { data: Rec }) => {
        const r = { id: ++id, ...data, problem: null, finishedAt: null };
        tables.flowSyncRun.push(r);
        return r;
      },
      update: async ({ where, data }: { where: { id: number }; data: Rec }) => Object.assign(tables.flowSyncRun.find((r) => r.id === where.id)!, data),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(client),
  };
  return { db: client as unknown as PrismaClient, tables };
}

const enq = (docketNo: string, o: Partial<EnquiryRow> = {}): EnquiryRow => ({
  docketNo, enquiryDate: "2026-12-01", party: "WBSEDCL", utility: null, quotationNo: null, contractNo: null, lostOrScope: null, quotationDate: null, accountHolder: null, allocatedTo: null,
  status: null, emailId: null, emailSubject: null, contactNo: null, reverseAuction: null, cvaValue: null, type: null, item: null, tenderQty: null, priceBasis: null, alRate: null, cuRate: null,
  tenderRefNo: null, source: "terminal", needsHuman: false, needsHumanWhy: null, ...o,
});

describe("storeSource", () => {
  it("adds rows, logs each changed field (old and new), keeps rows the source stopped giving", async () => {
    const { db, tables } = fakeDb();
    const first = await storeSource(db, "enquiries", [enq("ENQ-1"), enq("ENQ-2")]);
    expect(first).toMatchObject({ ok: true, added: 2, changed: 0, gone: 0 });
    expect(tables.flowChangeLog).toHaveLength(0); // the first copy is not logged row by row

    const second = await storeSource(db, "enquiries", [enq("ENQ-1", { allocatedTo: "AKASH" }), enq("ENQ-3")]);
    expect(second).toMatchObject({ ok: true, added: 1, changed: 1, gone: 1 });
    expect(tables.flowChangeLog.map((l) => `${l.rowKey} ${l.field} ${l.oldValue}→${l.newValue} by ${l.who}`).sort()).toEqual([
      "ENQ-1 allocatedTo null→AKASH by sync",
      "ENQ-2 _row present→gone by sync",
      "ENQ-3 _row null→added by sync",
    ]);
    const two = tables.flowEnquiry.find((r) => r.docketNo === "ENQ-2")!;
    expect(two.goneAt).toBeInstanceOf(Date); // kept, not deleted
    expect(tables.flowEnquiry.find((r) => r.docketNo === "ENQ-1")?.firstSeenAt).toBeInstanceOf(Date);

    await storeSource(db, "enquiries", [enq("ENQ-1", { allocatedTo: "AKASH" }), enq("ENQ-2"), enq("ENQ-3")]);
    expect(tables.flowEnquiry.find((r) => r.docketNo === "ENQ-2")?.goneAt).toBeNull();
  });

  it("keeps the last good rows when a read fails or comes back empty", async () => {
    const { db, tables } = fakeDb();
    await storeSource(db, "enquiries", [enq("ENQ-1")]);
    const failed = await storeSource(db, "enquiries", { problem: "terminal unreachable" });
    const empty = await storeSource(db, "enquiries", []);
    expect(failed).toMatchObject({ ok: false, problem: "terminal unreachable" });
    expect(empty.ok).toBe(false);
    expect(tables.flowEnquiry).toHaveLength(1);
    expect(tables.flowSyncRun.map((r) => r.problem)).toEqual([null, "terminal unreachable", "The source returned no rows; kept the last copy"]);
  });

  it("a partial read (new mails only) marks nothing gone", async () => {
    const { db, tables } = fakeDb();
    await storeSource(db, "enquiries", [enq("ENQ-1")]);
    const r = await storeSource(db, "enquiries", [enq("MAIL-9", { source: "mail" })], { partial: true });
    expect(r).toMatchObject({ ok: true, added: 1, gone: 0 });
    expect(tables.flowEnquiry.every((x) => x.goneAt === null)).toBe(true);
  });

  it("an ERP tender read never blanks the dashboard's fields, and the dashboard matches by tender ref. no.", async () => {
    const { db, tables } = fakeDb();
    const t = (o: Partial<TenderRow>): TenderRow => ({ tenderVrno: "TM26Y-00010", tenderRefNo: "GEM/2026/B/1", vrDate: "2026-10-01", utility: null, customer: null, description: null, tenderType: null, dueDate: null, bidSubmitted: null, minQtnLakh: null, maxQtnLakh: null, aiRelevance: null, approvals: null, assignedTo: null, participation: null, participationReason: null, result: null, emd: null, won: null, ...o });
    await storeSource(db, "erpTenders", [t({})]);
    await storeSource(db, "tenderDashboard", [t({ tenderVrno: "", tenderRefNo: "gem/2026/b/1", assignedTo: "TASHMITA", won: true, docketNo: "20799" })]);
    expect(tables.flowTender).toHaveLength(1);
    await storeSource(db, "erpTenders", [t({ customer: "WBSEDCL" })]);
    expect(tables.flowTender[0]).toMatchObject({ tenderVrno: "TM26Y-00010", assignedTo: "TASHMITA", won: true, customer: "WBSEDCL", inErp: true, inDashboard: true });
  });

  it("keeps a mail's sender only for @laserpowerinfra.com", async () => {
    const { db, tables } = fakeDb();
    await storeSource(db, "mailTrail", [
      { orderKey: "s426y 00136", keyType: "contract", mailDate: "2026-12-01", subject: "PO", sender: "Sumit <sumit@laserpowerinfra.com>", docType: "PO-LOA", link: "https://mail/1", source: "mail-mapping" },
      { orderKey: "S426Y-00136", keyType: "contract", mailDate: "2026-12-02", subject: "DI", sender: "someone@customer.in", docType: "DI", link: "https://mail/2", source: "mail-mapping" },
    ]);
    expect(tables.flowMailTrail.map((m) => [m.orderKey, m.sender])).toEqual([
      ["S426Y00136", "Sumit <sumit@laserpowerinfra.com>"],
      ["S426Y-00136", "external"],
    ]);
  });
});

describe("store helpers", () => {
  it("compares values canonically", () => {
    expect(canon({ b: 1, a: [2] })).toBe(canon({ a: [2], b: 1 }));
    expect(canon(undefined)).toBeNull();
    expect(diffRow({ a: 1, b: { x: 1 } }, { a: 1, b: { x: 2 }, c: 5 }, ["a", "b"])).toEqual([{ field: "b", old: '{"x":1}', new: '{"x":2}' }]);
    expect(diffRow({ a: 1 }, {}, ["a"])).toEqual([]); // a field the source does not give is left alone
  });
  it("makes mail keys and senders", () => {
    expect(senderOf("x@LaserPowerInfra.com")).toBe("x@LaserPowerInfra.com");
    expect(senderOf("x@gmail.com")).toBe("external");
    expect(senderOf("")).toBeNull();
    expect(mailKeyOf({ keyType: "contract", orderKey: "s1 2", link: null, mailDate: "2026-12-01", subject: "A" })).toBe("contract|S12|2026-12-01|A");
  });
});
