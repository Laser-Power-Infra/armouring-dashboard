"use server";

import { aiSpendOver } from "@/lib/assistant/spend";
import { changed } from "@/lib/cached";
import { bobbinLots, checkCoil, checkReceipt, relinkBobbins, type CoilForm, type ReceiptForm } from "@/lib/factory/entry";
import { syncBobbinLog } from "@/lib/factory/bobbin-log";
import { syncSpoolLots } from "@/lib/factory/spool-lots";
import { findItems, matchItem, type Item } from "@/lib/factory/items";
import { factoryMe } from "@/lib/factory/me";
import { CoilDraft, isPoint, readCoil, readReceipt, ReceiptDraft, type Point } from "@/lib/factory/ocr";
import { parsePhotoPath, photoBytes, photoInfo, PHOTO_MAX_BYTES, PHOTO_TYPES, PHOTOS_PER_ENTRY, removePhotoFiles } from "@/lib/factory/photos";
import { NO_RIGHT, type Right } from "@/lib/factory/rights";
import { actionDb, actionPlant } from "@/lib/plant-request";

// Entry needs a Factory right: Material in → "material", Steel to bobbin → "steel" (lib/factory/rights.ts).
// Everyone signed in may view. Removing also needs the right, and is for whoever saved it, or an admin.
type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

/** The right an entry point needs. */
const rightOf = (point: Point): Right => (point === "steel_bobbin" ? "steel" : "material");

/** Records photos the phone put in the store: checks each is really there, of this plant and point, and an image. */
export async function addPhotos(point: string, files: { pathname: string; name: string }[]): Promise<{ ok: true; photos: { id: number; name: string }[] } | Fail> {
  const me = await factoryMe();
  if (!me) return fail("Sign in to add photos.");
  if (!isPoint(point)) return fail("Unknown entry point.");
  if (!me.can(rightOf(point))) return fail(NO_RIGHT(rightOf(point)));
  if (!Array.isArray(files) || !files.length || files.length > PHOTOS_PER_ENTRY) return fail(`Add 1 to ${PHOTOS_PER_ENTRY} photos.`);
  const plant = await actionPlant();
  const db = await actionDb();
  const rows = [];
  for (const f of files) {
    const where = parsePhotoPath(String(f.pathname ?? ""));
    if (!where || where.plant !== plant || where.point !== point) return fail("A photo was stored in the wrong place. Try again.");
    const info = await photoInfo(f.pathname);
    if (!info) return fail("A photo did not reach the store. Try again.");
    if (!(PHOTO_TYPES as readonly string[]).includes(info.contentType) || info.size > PHOTO_MAX_BYTES) return fail("Only photos (JPEG, PNG, WebP) up to 8 MB.");
    rows.push({ point, blobPath: f.pathname, name: String(f.name ?? "photo").slice(0, 120), mimeType: info.contentType, size: info.size, takenBy: me.email });
  }
  const photos = await db.$transaction(rows.map((data) => db.factoryPhoto.create({ data, select: { id: true, name: true } })));
  return { ok: true, photos };
}

/** Drops a photo not yet saved in an entry: its file and its row. */
export async function discardPhoto(id: number): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in first.";
  const db = await actionDb();
  const p = await db.factoryPhoto.findUnique({ where: { id: Number(id) } });
  if (!p) return null;
  const right = isPoint(p.point) ? rightOf(p.point) : "material";
  if (!me.can(right)) return NO_RIGHT(right);
  if (p.receiptId || p.coilId) return "This photo belongs to a saved entry.";
  if (p.takenBy !== me.email && !me.admin) return "Only the person who took it can drop it.";
  await removePhotoFiles([p.blobPath]);
  await db.factoryPhoto.delete({ where: { id: p.id } });
  return null;
}

export type ReceiptRead = { party: string | null; docNo: string | null; docDate: string | null; note: string | null; unsure: string[]; lines: (ReceiptDraft["lines"][number] & { match: (Item & { by: string }) | null })[] };

async function photosFor(point: Point, ids: number[]) {
  const db = await actionDb();
  const list = await db.factoryPhoto.findMany({ where: { id: { in: ids.map(Number) }, point, receiptId: null, coilId: null } });
  return { db, list };
}

/** Reads the entry's photos into a draft. Nothing is saved but the draft on the photos and its cost. */
export async function readEntry(point: string, ids: number[]): Promise<{ ok: true; receipt?: ReceiptRead; coil?: CoilDraft } | Fail> {
  const me = await factoryMe();
  if (!me) return fail("Sign in first.");
  if (!isPoint(point)) return fail("Unknown entry point.");
  if (!me.can(rightOf(point))) return fail(NO_RIGHT(rightOf(point)));
  const key = process.env.CLAUDE_API_KEY;
  if (!key) return fail("Photo reading is not set up (no Claude key). Type the entry instead; the photos are kept.");
  if (await aiSpendOver()) return fail("This month's AI limit is reached. Type the entry instead; the photos are kept.");
  const { db, list } = await photosFor(point, ids);
  if (!list.length) return fail("Add photos first.");
  try {
    const photos = await Promise.all(list.map((p) => photoBytes(p.blobPath)));
    const { draft, costUsd } = point === "steel_bobbin" ? await readCoil(photos, key) : await readReceipt(photos, key);
    // The cost is shared out over the photos read together, so the month's total counts it once.
    await db.$transaction(list.map((p) => db.factoryPhoto.update({ where: { id: p.id }, data: { ocr: draft as object, ocrCostUsd: costUsd / list.length } })));
    if (point === "steel_bobbin") return { ok: true, coil: draft as CoilDraft };
    const r = draft as ReceiptDraft;
    const lines = await Promise.all(
      r.lines.map(async (l) => {
        const m = l.itemText || l.itemCode ? await matchItem(db, l.itemText ?? "", l.itemCode) : null;
        const item = m ? await db.factoryItem.findUnique({ where: { code: m.code }, select: { code: true, name: true, unit: true } }) : null;
        return { ...l, match: item ? { ...item, by: m!.by } : null };
      }),
    );
    return { ok: true, receipt: { party: r.party, docNo: r.docNo, docDate: r.docDate, note: r.note, unsure: r.unsure, lines } };
  } catch (e) {
    return fail(`The photos could not be read: ${(e as Error).message} Type the entry instead; the photos are kept.`);
  }
}

export async function searchItems(q: string): Promise<Item[]> {
  const me = await factoryMe();
  if (!me || !(me.can("material") || me.can("steel"))) return [];
  return findItems(await actionDb(), String(q ?? "").slice(0, 100));
}

async function linkPhotos(db: Awaited<ReturnType<typeof actionDb>>, point: Point, ids: number[], data: { receiptId: number } | { coilId: number }) {
  if (!ids.length) return;
  await db.factoryPhoto.updateMany({ where: { id: { in: ids }, point, receiptId: null, coilId: null }, data });
}

/** Saves a checked receipt. Each line is linked to an ERP item: the code chosen, else the automatic match, else left for the Not linked list. */
export async function saveReceipt(point: string, form: ReceiptForm): Promise<{ ok: true; id: number } | Fail> {
  const me = await factoryMe();
  if (!me) return fail("Sign in to save.");
  if (point !== "material_external" && point !== "material_inhouse") return fail("Unknown entry point.");
  if (!me.can("material")) return fail(NO_RIGHT("material"));
  const c = checkReceipt(form, point === "material_inhouse");
  if (!c.ok) return fail(c.error);
  const f = c.value;
  const db = await actionDb();
  const lines: { seq: number; itemText: string; itemCode: string | null; linkedBy: string | null; qty: number | null; unit: string | null; weightKg: number | null; lotNo: string | null; drumCode: string | null }[] = [];
  for (const [i, l] of f.lines.entries()) {
    const auto = await matchItem(db, l.itemText, l.itemCode);
    let itemCode: string | null = null;
    let linkedBy: string | null = null;
    if (l.itemCode) {
      const known = await db.factoryItem.findUnique({ where: { code: l.itemCode.toUpperCase() }, select: { code: true } });
      if (!known) return fail(`Line ${i + 1}: item code ${l.itemCode} is not in the ERP item master.`);
      itemCode = known.code;
      linkedBy = auto?.code === known.code ? auto.by : me.email;
    } else if (auto) [itemCode, linkedBy] = [auto.code, auto.by];
    lines.push({ seq: i + 1, itemText: l.itemText, itemCode, linkedBy, qty: l.qty, unit: l.unit, weightKg: l.weightKg, lotNo: l.lotNo, drumCode: l.drumCode });
  }
  const id = await db.$transaction(async (tx) => {
    const r = await tx.materialReceipt.create({
      data: { source: f.source, party: f.party, docNo: f.docNo, docDate: f.docDate ? new Date(`${f.docDate}T00:00:00Z`) : null, note: f.note, savedBy: me.email, lines: { create: lines } },
      select: { id: true },
    });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "receipt", key: String(r.id), action: "add", detail: { party: f.party, docNo: f.docNo, lines: lines.length } } });
    return r.id;
  });
  await linkPhotos(db, point, f.photoIds, { receiptId: id });
  changed();
  return { ok: true, id };
}

/** Saves a checked coil and its bobbins; each bobbin gets its lot from the Bobbin Log when the log has it. */
export async function saveCoil(form: CoilForm): Promise<{ ok: true; id: number } | Fail> {
  const me = await factoryMe();
  if (!me) return fail("Sign in to save.");
  if (!me.can("steel")) return fail(NO_RIGHT("steel"));
  const c = checkCoil(form);
  if (!c.ok) return fail(c.error);
  const f = c.value;
  const db = await actionDb();
  const lots = await bobbinLots(db, f.bobbins.map((b) => b.bobbinNo));
  const id = await db.$transaction(async (tx) => {
    const coil = await tx.steelCoil.create({
      data: { coilNo: f.coilNo, heatNo: f.heatNo, weightKg: f.weightKg, itemText: f.itemText, savedBy: me.email, bobbins: { create: f.bobbins.map((b) => ({ ...b, lotNo: lots.get(b.bobbinNo.toUpperCase()) ?? null })) } },
      select: { id: true },
    });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "coil", key: String(coil.id), action: "add", detail: { coilNo: f.coilNo, bobbins: f.bobbins.length } } });
    return coil.id;
  });
  await linkPhotos(db, "steel_bobbin", f.photoIds, { coilId: id });
  changed();
  return { ok: true, id };
}

/** Sets (or clears) the ERP item of one receipt line by hand: the Not linked list's fix. */
export async function linkLineItem(lineId: number, code: string | null): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in first.";
  if (!me.can("material")) return NO_RIGHT("material");
  const db = await actionDb();
  const line = await db.materialReceiptLine.findUnique({ where: { id: Number(lineId) }, select: { id: true, receiptId: true, itemCode: true } });
  if (!line) return "That line is gone.";
  const item = code ? await db.factoryItem.findUnique({ where: { code: String(code).toUpperCase() }, select: { code: true } }) : null;
  if (code && !item) return `Item code ${code} is not in the ERP item master.`;
  await db.$transaction([
    db.materialReceiptLine.update({ where: { id: line.id }, data: { itemCode: item?.code ?? null, linkedBy: item ? me.email : null } }),
    db.factoryChange.create({ data: { by: me.email, tbl: "receipt_line", key: String(line.id), action: item ? "add" : "remove", detail: { from: line.itemCode, to: item?.code ?? null } } }),
  ]);
  changed();
  return null;
}

/** Removes a saved entry with its photos. Needs the entry's right; then whoever saved it, or an admin. */
export async function removeEntry(kind: "receipt" | "coil", id: number): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in first.";
  const right: Right = kind === "coil" ? "steel" : "material";
  if (!me.can(right)) return NO_RIGHT(right);
  const db = await actionDb();
  const row = kind === "receipt" ? await db.materialReceipt.findUnique({ where: { id: Number(id) }, include: { photos: true } }) : await db.steelCoil.findUnique({ where: { id: Number(id) }, include: { photos: true } });
  if (!row) return null;
  if (row.savedBy !== me.email && !me.admin) return "Only the person who saved it, or an admin, can remove it.";
  await db.$transaction(async (tx) => {
    await tx.factoryPhoto.deleteMany({ where: { id: { in: row.photos.map((p) => p.id) } } });
    if (kind === "receipt") await tx.materialReceipt.delete({ where: { id: row.id } });
    else await tx.steelCoil.delete({ where: { id: row.id } });
    await tx.factoryChange.create({ data: { by: me.email, tbl: kind, key: String(row.id), action: "remove", detail: { photos: row.photos.length } } });
  });
  await removePhotoFiles(row.photos.map((p) => p.blobPath)).catch(() => undefined);
  changed();
  return null;
}

/** Looks in the Bobbin Log again for bobbins saved before the log had them. */
export async function recheckBobbins(): Promise<{ found: number; sheet: string } | Fail> {
  const me = await factoryMe();
  if (!me) return fail("Sign in first.");
  if (!me.can("steel")) return fail(NO_RIGHT("steel"));
  const db = await actionDb();
  // Kharagpur's Bobbin Log is a Google Sheet: read it fresh first; if it cannot be read, the last copy is used.
  if ((await actionPlant()) === "kgp") await syncSpoolLots(db).catch(() => undefined); // lot details only; a failure keeps the last copy
  const sheet = (await actionPlant()) === "kgp" ? await syncBobbinLog(db).then((b) => `Bobbin Log read: ${b.rows} rows.`, (e: Error) => `Bobbin Log sheet not read (${e.message}); used the last copy.`) : "";
  const found = await relinkBobbins(db);
  changed();
  return { found, sheet };
}
