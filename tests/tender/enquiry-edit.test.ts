import { describe, expect, it } from "vitest";
import { classifyTenderPurchase, planAllocation, type TenderAllocationRow } from "../../lib/tender/allocation.ts";
import { batchUpdateAllocatedTo, checkValue, normalizeLostStillScope, updateAllocatedTo, updateField } from "../../lib/tender/enquiry-edit.ts";
import { activeRates, labelled, type TenderRow } from "../../lib/tender/enquiry-detail.ts";

type T = { docketNumber: string; partyName: string | null; allocatedTo: string | null; status?: string | null; LostStillScope?: string | null; lastSyncedAt?: Date };

/** A tiny in-memory stand-in for the Prisma calls the edits make (where: docketNumber / partyName / unallocated). */
function fakeDb(rows: T[]) {
  const audit: { pk: string; changes: unknown }[] = [];
  const unalloc = (r: T) => r.allocatedTo === null || r.allocatedTo === "";
  const match = (r: T, w: Record<string, unknown>) =>
    (w.docketNumber === undefined || (typeof w.docketNumber === "string" ? r.docketNumber === w.docketNumber : r.docketNumber !== (w.docketNumber as { not: string }).not)) &&
    (w.partyName === undefined || r.partyName === w.partyName) &&
    (w.OR === undefined || unalloc(r)) &&
    (w.allocatedTo === undefined || r.allocatedTo !== null);
  const smartsheetTender = {
    findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter((r) => match(r, where)),
    findUnique: async ({ where }: { where: { docketNumber: string } }) => rows.find((r) => r.docketNumber === where.docketNumber) ?? null,
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<T> }) => {
      const hit = rows.filter((r) => match(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    updateManyAndReturn: async (a: { where: Record<string, unknown>; data: Partial<T> }) => {
      const hit = rows.filter((r) => match(r, a.where));
      hit.forEach((r) => Object.assign(r, a.data));
      return hit.map((r) => ({ docketNumber: r.docketNumber }));
    },
    update: async ({ where, data }: { where: { docketNumber: string }; data: Partial<T> }) => Object.assign(rows.find((r) => r.docketNumber === where.docketNumber)!, data),
  };
  const auditLog = {
    create: async ({ data }: { data: { pk: string; changes: unknown } }) => audit.push(data),
    createMany: async ({ data }: { data: { pk: string; changes: unknown }[] }) => audit.push(...data),
  };
  const tx = { smartsheetTender, auditLog };
  const db = { ...tx, $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { db: db as never, rows, audit };
}

describe("Allocated To (databaseSmartsheetService.js:212-296)", () => {
  const seed = (): T[] => [
    { docketNumber: "D1", partyName: "NTPC", allocatedTo: null },
    { docketNumber: "D2", partyName: "NTPC", allocatedTo: "" },
    { docketNumber: "D3", partyName: "NTPC", allocatedTo: "AKASH" },
    { docketNumber: "D4", partyName: "WBSEDCL", allocatedTo: null },
    { docketNumber: "D5", partyName: "X", allocatedTo: "PRITIKANA, TASHMITA" },
  ];

  it("rejects blank and unknown names; a name from a multi-name cell is known", async () => {
    const { db } = fakeDb(seed());
    expect(await updateAllocatedTo(db, "a@x", "D1", "  ")).toEqual({ success: false, error: "An assignee must be selected" });
    expect(await updateAllocatedTo(db, "a@x", "D1", "NOBODY")).toEqual({ success: false, error: "Invalid assignee" });
    expect(await updateAllocatedTo(db, "a@x", "D1", "TASHMITA")).toEqual({ success: true });
  });

  it("is permanent once set; the same name again is fine; then the same party's unallocated dockets follow", async () => {
    const { db, rows, audit } = fakeDb(seed());
    expect(await updateAllocatedTo(db, "a@x", "D1", "AKASH")).toEqual({ success: true });
    expect(await updateAllocatedTo(db, "a@x", "D1", "AKASH")).toEqual({ success: true });
    expect(await updateAllocatedTo(db, "a@x", "D1", "TASHMITA")).toEqual({ success: false, error: "Allocated To is already assigned and cannot be changed" });
    expect(await updateAllocatedTo(db, "a@x", "NOPE", "AKASH")).toEqual({ success: false, error: "Record not found" });
    const b = await batchUpdateAllocatedTo(db, "a@x", "D1", "AKASH");
    expect(b).toEqual({ success: true, updatedCount: 1, updatedDocketNumbers: ["D2"] });
    expect(rows.find((r) => r.docketNumber === "D4")!.allocatedTo).toBeNull();
    expect(audit.map((a) => a.pk)).toEqual(["D1", "D2"]);
    expect(await batchUpdateAllocatedTo(db, "a@x", "D1", "TASHMITA")).toEqual({ success: false, error: "Source record is not assigned to this assignee" });
  });
});

describe("the other edits (databaseSmartsheetService.js:298-430)", () => {
  it("Lost / Still Scope: only those two or null", () => {
    expect(normalizeLostStillScope(" Lost ")).toEqual({ ok: true, value: "Lost" });
    expect(normalizeLostStillScope("")).toEqual({ ok: true, value: null });
    expect(normalizeLostStillScope("Awarded")).toEqual({ ok: false, error: "Invalid value. Allowed: Lost, Still Scope" });
  });
  it("Reverse Auction yes / no / clear; text blank clears", () => {
    expect(checkValue("reverseAuction", "maybe").ok).toBe(false);
    expect(checkValue("reverseAuction", null)).toEqual({ ok: true, value: null });
    expect(checkValue("status", "")).toEqual({ ok: true, value: null });
    expect(checkValue("status", "x".repeat(6000)).ok).toBe(false);
  });
  it("writes the column with lastSyncedAt and audits the change; a missing docket is not found", async () => {
    const { db, rows, audit } = fakeDb([{ docketNumber: "D1", partyName: null, allocatedTo: null, status: "old" }]);
    expect(await updateField(db, "a@x", "D1", "status", "Quoted")).toEqual({ success: true });
    expect(rows[0].status).toBe("Quoted");
    expect(rows[0].lastSyncedAt).toBeInstanceOf(Date);
    expect(audit).toEqual([expect.objectContaining({ pk: "D1", changes: { status: { old: "old", new: "Quoted" } } })]);
    expect(await updateField(db, "a@x", "D9", "status", "x")).toEqual({ success: false, error: "Record not found" });
    expect(await updateField(db, "a@x", "D1", "lostStillScope", "Won")).toEqual({ success: false, error: "Invalid value. Allowed: Lost, Still Scope" });
  });
});

describe("Allocate tender (lib/tenderAllocation.ts)", () => {
  it("classifies the category as laser-tender does", () => {
    expect(["", "Tender", "Laser Tender", "Bugetary", "Purchase", "other", null].map(classifyTenderPurchase)).toEqual(["null", "tender", "tender", "budgetary", "purchase", "null", "null"]);
  });
  it("goes round-robin by category then docket, continuing from the count already held", () => {
    const row = (id: string, cat: string | null): TenderAllocationRow => ({ id, docketNumber: `ENQ-${id}`, accountHolder: "PUJA AGARWAL", tenderPurchase: cat, allocatedTo: null });
    const plan = planAllocation([row("10", "Tender"), row("2", "Tender"), row("3", null), row("4", "Purchase")], 5);
    // start 5 -> RITWICK; order: null (3), tender (2, 10), purchase (4)
    expect(plan.rows.map((r) => [r.docketNumber, r.after.allocatedTo])).toEqual([
      ["ENQ-3", "RITWICK"],
      ["ENQ-2", "TASHMITA"],
      ["ENQ-10", "AKASH"],
      ["ENQ-4", "PRITIKANA"],
    ]);
    expect(plan.byCategory.tender).toMatchObject({ total: 2, TASHMITA: 1, AKASH: 1, skipped: 0 });
    expect(plan.totalMatched).toBe(4);
  });
});

describe("detail (lib/enquiryRead.ts:75-82)", () => {
  it("lists non-empty columns with their sheet titles; ticks read Yes, unticked are left out", () => {
    const out = labelled("sales_enquiry", { docket_no: "ENQ-1", party_name: " ", enquiry_status: true, created_by: false });
    expect(out).toEqual([
      { label: "Docket No (Debosmita Nath)", value: "ENQ-1" },
      { label: "Enquiry Status (Acc Holder)", value: "Yes" },
    ]);
  });
  it("raw materials: only rates set and not 0", () => {
    const t = { aluminiumPrice: 250, aluminiumAlloyPrice: 0, copperTapePrice: null, fillerPrice: 80 } as unknown as TenderRow;
    expect(activeRates(t)).toEqual([
      { label: "Al", price: 250 },
      { label: "Filler", price: 80 },
    ]);
  });
});
