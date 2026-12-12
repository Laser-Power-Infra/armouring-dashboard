"use server";

import { changed } from "@/lib/cached";
import { auth } from "@/auth";
import { noSources, PLANTS } from "@/lib/plants";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { syncSources } from "@/lib/cards/load";
import { can } from "@/lib/access/roles";

/** Sync every connected sheet and SFG now, as the scheduled job does. Data only: no card version is made. Admin and IT (edit.connections). */
export async function syncNow(): Promise<string | null> {
  const db = await actionDb();
  if (!can((await auth())?.user, "edit.connections")) return "Only the admin or IT can start a sync. Sign in again.";
  const plant = await actionPlant();
  if (!PLANTS[plant].sources) return noSources(plant);
  try {
    await syncSources(db);
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed: show the new times anyway.
    changed();
    return (e as Error).message;
  }
  changed();
  return null;
}

