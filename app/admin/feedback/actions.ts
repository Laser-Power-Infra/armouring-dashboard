"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { decide } from "@/lib/assistant/feedback";
import { db } from "@/lib/db";

/** One decision of the MD on a feedback report; logged with the admin's email and time. */
export async function decideFeedback(form: FormData) {
  const user = (await auth())?.user;
  const back = (err?: string) => redirect(`/admin/feedback${err ? `?err=${encodeURIComponent(err)}` : ""}`);
  if (!user || !can(user, "edit.users")) return back("Only the admin can decide feedback.");
  const id = Number(form.get("id"));
  const item = Number.isInteger(id) ? await db.feedback.findUnique({ where: { id }, select: { id: true, status: true } }) : null;
  if (!item) return back(`No report ${form.get("id")}.`);
  const str = (k: string) => (form.get(k) === null ? undefined : String(form.get(k)));
  const d = decide(item, String(form.get("action")), { priority: str("priority"), target: str("target"), reason: str("reason"), mergedInto: str("mergedInto") });
  if (typeof d === "string") return back(`#${id}: ${d}`);
  if (d.mergedInto && !(await db.feedback.findUnique({ where: { id: d.mergedInto }, select: { id: true } }))) return back(`#${id}: no report ${d.mergedInto} to merge into.`);
  // Only the row as read is changed: a second click on an old page does not undo a newer decision.
  const done = await db.feedback.updateMany({ where: { id, status: item.status }, data: { ...d, decidedBy: user.email ?? "admin", decidedAt: new Date() } });
  back(done.count ? undefined : `#${id} was changed by someone else meanwhile. Check it again.`);
}
