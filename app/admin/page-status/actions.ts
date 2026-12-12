"use server";

import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { savePageSummary } from "@/lib/tender/page-summary";

/** laser-tender actions/pageSummary.ts:19-37: admins only; the reason comes back when the text is not taken. */
export async function savePageSummaryAction(key: string, text: string): Promise<{ success: boolean; error?: string }> {
  try {
    const user = (await auth())?.user;
    if (!can(user, "edit.users")) throw new Error("Only an admin can edit page summaries");
    await savePageSummary(db, key, text, user!.email ?? "admin");
    changed();
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "An unexpected server error occurred." };
  }
}
