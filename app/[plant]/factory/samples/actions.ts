"use server";

import { changed } from "@/lib/cached";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { checksFor } from "@/lib/factory/sampling-data";
import { isSampleStage, judge, latestEdition, limitOf, pickDrums, scaleFor, standardFor } from "@/lib/factory/sampling";
import { actionDb } from "@/lib/plant-request";

// Sampling, lot limits and readings need the "samples" right; the IS rule tables need the "rules" right.
/** Starts sampling a lot at a stage: the standard by the lot's insulation, its latest edition, n from Table 9, drums picked at random. */
export async function startSampling(f: { lotNo: string; stage: string; drums: number; insulation?: string | null }): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const me = await factoryMe();
  if (!me) return { ok: false, error: "Sign in first." };
  if (!me.can("samples")) return { ok: false, error: NO_RIGHT("samples") };
  const lotNo = String(f.lotNo ?? "").trim();
  const drums = Number(f.drums);
  if (!lotNo) return { ok: false, error: "Choose the lot." };
  if (!isSampleStage(f.stage)) return { ok: false, error: "Choose the stage." };
  if (!Number.isInteger(drums) || drums < 1 || drums > 5000) return { ok: false, error: "Type the number of drums in the lot (1 to 5000)." };
  const db = await actionDb();
  const existing = await db.stageLot.findUnique({ where: { lotNo_stage: { lotNo, stage: f.stage } }, select: { id: true } });
  if (existing) return { ok: true, id: existing.id };
  const orders = await db.kgpOrder.findMany({ where: { lotNo }, select: { insulation: true } });
  const std = standardFor(orders.find((o) => o.insulation)?.insulation ?? f.insulation);
  if (!std) return { ok: false, error: "The lot's insulation is not XLPE or PVC in Club & Run, so the standard is not known." };
  const scale = await db.isSampling.findMany({ where: { standard: std.standard } });
  const edition = latestEdition(scale);
  if (!edition) return { ok: false, error: `No scale of sampling is loaded for ${std.standard}.` };
  const s = scaleFor(scale.filter((r) => r.edition === edition), drums);
  if (!s) return { ok: false, error: `The ${std.standard}:${edition} scale has no row for ${drums} drums.` };
  const lot = await db.$transaction(async (tx) => {
    const l = await tx.stageLot.create({ data: { lotNo, stage: f.stage, standard: std.standard, edition, drums, sample: s.sample, accept: s.accept, picked: pickDrums(drums, s.sample), startedBy: me.email }, select: { id: true } });
    await tx.factoryChange.create({ data: { by: me.email, tbl: "stage_lot", key: String(l.id), action: "add", detail: { lotNo, stage: f.stage, drums } } });
    return l;
  });
  changed();
  return { ok: true, id: lot.id };
}

/** Sets the lot's limit of a check whose limit is given per lot (from the drawing / GTP). */
export async function setLotLimit(stageLotId: number, checkId: number, limit: number | null): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in first.";
  if (!me.can("samples")) return NO_RIGHT("samples");
  if (limit !== null && !Number.isFinite(Number(limit))) return "Type a number.";
  const db = await actionDb();
  const lot = await db.stageLot.findUnique({ where: { id: Number(stageLotId) } });
  if (!lot) return "That lot is gone.";
  const limits = { ...((lot.limits ?? {}) as Record<string, number>) };
  if (limit === null) delete limits[String(checkId)];
  else limits[String(checkId)] = Number(limit);
  await db.$transaction([
    db.stageLot.update({ where: { id: lot.id }, data: { limits } }),
    db.factoryChange.create({ data: { by: me.email, tbl: "stage_lot_limit", key: `${lot.id}:${checkId}`, action: limit === null ? "remove" : "add", detail: { limit } } }),
  ]);
  changed();
  return null;
}

/** One reading on one picked drum. Pass/Fail comes back at once; the limit and edition are kept with it. */
export async function saveReading(stageLotId: number, drumNo: number, checkId: number, value: number | null, ok: boolean | null): Promise<{ ok: true; pass: boolean } | { ok: false; error: string }> {
  const me = await factoryMe();
  if (!me) return { ok: false, error: "Sign in first." };
  if (!me.can("samples")) return { ok: false, error: NO_RIGHT("samples") };
  const db = await actionDb();
  const lot = await db.stageLot.findUnique({ where: { id: Number(stageLotId) } });
  if (!lot) return { ok: false, error: "That lot is gone." };
  if (!lot.picked.includes(Number(drumNo))) return { ok: false, error: "That drum was not picked for this lot." };
  const check = (await checksFor(db, lot.standard, lot.edition, lot.stage)).find((c) => c.id === Number(checkId));
  if (!check) return { ok: false, error: "That check does not apply here." };
  const limit = limitOf(check, (lot.limits ?? {}) as Record<string, number>);
  const v = check.kind === "ok" ? null : value === null || value === undefined ? null : Number(value);
  const pass = judge(check.kind, limit, v, check.kind === "ok" ? ok : null);
  if (pass === null) return { ok: false, error: check.kind === "ok" ? "Choose Pass or Fail." : limit === null ? "Set this check's limit for the lot first." : "Type the reading." };
  const data = { checkName: check.name, value: v, ok: check.kind === "ok" ? ok : null, limit, kind: check.kind, pass, edition: `${lot.standard}:${lot.edition}`, by: me.email, at: new Date() };
  await db.cutSample.upsert({ where: { stageLotId_drumNo_checkId: { stageLotId: lot.id, drumNo: Number(drumNo), checkId: check.id } }, create: { stageLotId: lot.id, drumNo: Number(drumNo), checkId: check.id, ...data }, update: data });
  changed();
  return { ok: true, pass };
}

/** "rules" right: change a check's fixed limit (null = given per lot) or switch it off. Readings already taken keep their limit. */
export async function updateCheck(id: number, patch: { limit: number | null; active: boolean }): Promise<string | null> {
  const me = await factoryMe();
  if (!me) return "Sign in first.";
  if (!me.can("rules")) return NO_RIGHT("rules");
  if (patch.limit !== null && !Number.isFinite(Number(patch.limit))) return "Type a number, or leave it empty for a per-lot limit.";
  const db = await actionDb();
  const was = await db.isCheck.findUnique({ where: { id: Number(id) } });
  if (!was) return "That check is gone.";
  await db.$transaction([
    db.isCheck.update({ where: { id: was.id }, data: { limit: patch.limit === null ? null : Number(patch.limit), active: !!patch.active } }),
    db.factoryChange.create({ data: { by: me.email, tbl: "is_check", key: String(was.id), action: "add", detail: { from: { limit: was.limit, active: was.active }, to: patch } } }),
  ]);
  changed();
  return null;
}
