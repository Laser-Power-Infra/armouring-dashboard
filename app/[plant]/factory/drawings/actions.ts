"use server";

import { changed } from "@/lib/cached";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { checkUrl, MATCH_KINDS, type MatchKind } from "@/lib/factory/stages";
import { actionDb } from "@/lib/plant-request";

export type DrawingForm = { title: string; url: string; matchKind: string; matchValue: string };

/**
 * Adds a drawing link (needs the "drawings" right); it then links itself to every matching order. Returns the reason when it cannot save.
 */
export async function addDrawing(f: DrawingForm): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to add a drawing.";
  if (!me.can("drawings")) return NO_RIGHT("drawings");
  const title = String(f.title ?? "").trim();
  const url = String(f.url ?? "").trim();
  const matchValue = String(f.matchValue ?? "").trim();
  if (!title) return "Give the drawing a name.";
  if (title.length > 200) return "The name is too long (200 characters at most).";
  const bad = checkUrl(url);
  if (bad) return bad;
  if (!(MATCH_KINDS as readonly string[]).includes(f.matchKind)) return "Choose what the drawing matches on.";
  if (!matchValue) return "Type the FG item code or cable it belongs to.";
  const db = await actionDb();
  const kind = f.matchKind as MatchKind;
  const dup = await db.factoryDrawing.findFirst({ where: { url, matchKind: kind, matchValue: { equals: matchValue, mode: "insensitive" } } });
  if (dup) return `This link is already added for ${matchValue}.`;
  await db.$transaction(async (tx) => {
    const d = await tx.factoryDrawing.create({ data: { title, url, matchKind: kind, matchValue, addedBy: me.email } });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "drawing", key: String(d.id), action: "add", detail: { title, url, matchKind: kind, matchValue } } });
  });
  changed();
  return null;
}

/** Removes a drawing link: the person who added it (if they still have the "drawings" right), or an admin. Logged with what it was. */
export async function removeDrawing(id: number): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in to remove a drawing.";
  const db = await actionDb();
  const d = await db.factoryDrawing.findUnique({ where: { id: Number(id) } });
  if (!d) return "This drawing was already removed.";
  if (!me.admin) {
    if (d.addedBy !== me.email) return `Only ${d.addedBy} or an admin can remove this drawing.`;
    if (!me.can("drawings")) return NO_RIGHT("drawings");
  }
  await db.$transaction(async (tx) => {
    await tx.factoryDrawing.delete({ where: { id: d.id } });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "drawing", key: String(d.id), action: "remove", detail: { title: d.title, url: d.url, matchKind: d.matchKind, matchValue: d.matchValue } } });
  });
  changed();
  return null;
}
