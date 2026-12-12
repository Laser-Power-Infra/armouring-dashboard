"use server";

// laser-tender actions/tenders.ts:38-262 (allocateTenders and the update* actions): same calls, our auth and audit actor.
import { auth } from "@/auth";
import { changed } from "@/lib/cached";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { allocateTenders, type TenderAllocationPlan } from "@/lib/tender/allocation";
import { batchUpdateAllocatedTo, isEditField, updateAllocatedTo, updateField, type EditResult } from "@/lib/tender/enquiry-edit";

/** Signed in with an enquiry or tender business role, or admin (who holds every permission). */
async function editor(): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user || !(can(user, "edit.enquiry") || can(user, "edit.tender"))) return null;
  return user.email ?? user.id;
}
const DENIED: EditResult = { success: false, error: "You can view this, but not change it: it needs an enquiry or tender role (ask the admin)." };
const fail = (err: unknown): EditResult => ({ success: false, error: err instanceof Error ? err.message : "Unexpected error" });

/**
 * One inline edit of a docket. Allocated To: permanent once set, then every other unallocated docket of the same party
 * goes to the same person (laser-tender app/page.tsx:334-358 calls batchUpdateAllocatedTo right after).
 */
export async function editEnquiry(docketNumber: string, field: string, value: string | null): Promise<EditResult> {
  const actor = await editor();
  if (!actor) return DENIED;
  if (typeof docketNumber !== "string" || !docketNumber.trim() || !isEditField(field)) return { success: false, error: "Invalid request" };
  try {
    if (field === "allocatedTo") {
      const r = await updateAllocatedTo(db, actor, docketNumber, value);
      if (!r.success) return r;
      const batch = await batchUpdateAllocatedTo(db, actor, docketNumber, value);
      // app/page.tsx:350-352: a failed same-party fill does not undo the allocation.
      if (!batch.success) console.error("Same-party auto-fill failed:", batch.error);
      changed();
      return { success: true, updatedCount: batch.updatedCount, updatedDocketNumbers: batch.updatedDocketNumbers };
    }
    const r = await updateField(db, actor, docketNumber, field, value);
    if (r.success) changed();
    return r;
  } catch (err) {
    return fail(err);
  }
}

/** laser-tender actions/tenders.ts:38-56 "Allocate tender". */
export async function allocateTendersAction(): Promise<{ success: boolean; error?: string; updatedCount?: number; allocationSummary?: TenderAllocationPlan["byCategory"] }> {
  const actor = await editor();
  if (!actor) return DENIED;
  try {
    const result = await allocateTenders(db, actor);
    changed();
    return { success: true, updatedCount: result.totalUpdated, allocationSummary: result.byCategory };
  } catch (err) {
    console.error("[TenderAllocation] Error:", err);
    return { success: false, error: err instanceof Error ? err.message : "Failed to allocate tenders." };
  }
}
