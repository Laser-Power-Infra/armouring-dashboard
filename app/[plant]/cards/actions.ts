"use server";

import { changed } from "@/lib/cached";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { buildCards } from "@/lib/cards/load";
import { noSources, PLANTS } from "@/lib/plants";

/** Syncs every source table and stores a new version of the cards from that data. Returns the reason when it cannot. */
export async function regenerateCards(_prev: string | null, note: string): Promise<string | null> {
  const db = await actionDb();
  const user = (await auth())?.user;
  if (!user) return "Sign in to make a new version of the cards.";
  const plant = await actionPlant();
  if (!PLANTS[plant].sources) return noSources(plant);
  try {
    await buildCards(db, { note: String(note ?? "").slice(0, 500), by: user.email ?? user.name ?? "signed-in user" });
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed.
    changed();
    return (e as Error).message;
  }
  changed();
  redirect(`/${plant}/cards/production`); // the new revision is the latest
}

/** The issue is confirmed: its pages stop printing the review mark. */
export async function confirmIssue(id: number) {
  const db = await actionDb();
  if (PLANTS[await actionPlant()].status === "demo") throw new Error("Demo plant: cards are not issued.");
  if (!Number.isInteger(id)) return;
  // A withdrawn card is never issued.
  const one = await db.cardIssue.findUnique({ where: { id }, select: { checks: true } });
  if ((one?.checks as { withdrawn?: unknown } | null)?.withdrawn) throw new Error("This card was withdrawn: it cannot be confirmed.");
  // An imported card (scripts/import-card-no2.ts) is read-only: it stays as issued.
  // issuedBy is null on cards made by the button or script; SQL NOT on null matches nothing, so null is listed apart.
  await db.cardIssue.updateMany({ where: { id, OR: [{ issuedBy: null }, { NOT: { issuedBy: { startsWith: "Imported:" } } }] }, data: { review: false } });
  changed();
}
