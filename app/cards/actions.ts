"use server";

import { changed } from "@/lib/cached";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { buildCards } from "@/lib/cards/load";

/** Syncs every source table and stores a new version of the cards from that data. Returns the reason when it cannot. */
export async function regenerateCards(_prev: string | null, note: string): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user) return "Sign in to make a new version of the cards.";
  try {
    await buildCards(db, { note: String(note ?? "").slice(0, 500), by: user.email ?? user.name ?? "signed-in user" });
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed.
    changed();
    return (e as Error).message;
  }
  changed();
  redirect("/cards/production"); // the new revision is the latest
}

/** The issue is confirmed: its pages stop printing the review mark. */
export async function confirmIssue(id: number) {
  if (!Number.isInteger(id)) return;
  // An imported card (scripts/import-card-no2.ts) is read-only: it stays as issued.
  // issuedBy is null on cards made by the button or script; SQL NOT on null matches nothing, so null is listed apart.
  await db.cardIssue.updateMany({ where: { id, OR: [{ issuedBy: null }, { NOT: { issuedBy: { startsWith: "Imported:" } } }] }, data: { review: false } });
  changed();
}
