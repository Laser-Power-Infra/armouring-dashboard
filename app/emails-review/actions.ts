"use server";

import { auth } from "@/auth";
import { fullAccess } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { saveTypeCell } from "@/lib/whatsapp-tasks/engine";

/** One cell of the Follow-up types table (Puja's instruction, who to forward to, days before it is sent again): admins only. Returns an error or null. */
export async function saveFollowupType(code: string, column: string, value: string): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user || !fullAccess(user.role)) return "Only an admin can change the follow-up types.";
  try {
    const error = await saveTypeCell(prismaDb(db), code, column, value, user.email ?? user.name ?? "admin");
    if (!error) changed();
    return error;
  } catch (e) {
    return e instanceof Error ? e.message : "Could not save.";
  }
}
