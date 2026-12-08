"use server";

import { changed } from "@/lib/cached";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { actionDb } from "@/lib/plant-request";
import { plantToday } from "@/lib/club/load";
import { addDays, docRulesFrom, INSPECTION_DOCS_KEY } from "@/lib/sales/inspection-docs";

async function who(right: "inspdocs" | "rules") {
  const me = await factoryMe();
  if (!me) return { error: "Sign in to change this." } as const;
  if (!me.can(right)) return { error: NO_RIGHT(right) } as const;
  return { me } as const;
}
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** The documents list and how many days before the inspection they are due (needs the "rules" right). Logged. */
export async function saveDocRules(f: { docLeadDays: string; documents: string }): Promise<string | null> {
  const w = await who("rules");
  if ("error" in w) return w.error ?? "Not allowed.";
  const days = Number(f.docLeadDays);
  if (!Number.isInteger(days) || days < 0 || days > 30) return "Days before the inspection must be a whole number from 0 to 30.";
  const documents = [...new Set(String(f.documents ?? "").split("\n").map((d) => d.trim()).filter(Boolean))];
  if (!documents.length) return "List at least one document, one per line.";
  const value = { docLeadDays: days, documents };
  const db = await actionDb();
  const old = docRulesFrom((await db.setting.findUnique({ where: { key: INSPECTION_DOCS_KEY } }))?.value);
  await db.$transaction([
    db.setting.upsert({
      where: { key: INSPECTION_DOCS_KEY },
      create: { key: INSPECTION_DOCS_KEY, value, description: "Inspection documents each offer needs, and the days before the inspection they must be ready", updatedBy: w.me.email },
      update: { value, updatedBy: w.me.email },
    }),
    db.factoryChange.create({ data: { by: w.me.email, tbl: "setting", key: INSPECTION_DOCS_KEY, action: "edit", detail: { old, new: value } } }),
  ]);
  changed();
  return null;
}

/** Marks one document of an offer ready, or not ready. Logged. */
export async function setDocReady(offerNo: string, doc: string, ready: boolean): Promise<string | null> {
  const w = await who("inspdocs");
  if ("error" in w) return w.error ?? "Not allowed.";
  if (typeof offerNo !== "string" || !offerNo || typeof doc !== "string" || !doc) return "Unknown document.";
  const db = await actionDb();
  if (!(await db.salesOffer.findFirst({ where: { offerNo }, select: { offerNo: true } }))) return `${offerNo} is not an offer in the ERP copy.`;
  const key = { offerNo_doc: { offerNo, doc } };
  const log = db.factoryChange.create({ data: { by: w.me.email, tbl: "inspection_doc_ready", key: `${offerNo}|${doc}`, action: ready ? "add" : "remove", detail: { offerNo, doc } } });
  if (ready) await db.$transaction([db.inspectionDocReady.upsert({ where: key, create: { offerNo, doc, readyBy: w.me.email }, update: {} }), log]);
  else if (await db.inspectionDocReady.findUnique({ where: key })) await db.$transaction([db.inspectionDocReady.delete({ where: key }), log]);
  changed();
  return null;
}

/** A drum's actual cut length for an offer line's packing list. Logged. */
export async function addDrum(f: { offerNo: string; offerSlno: number; drumNo: string; lengthM: string }): Promise<string | null> {
  const w = await who("inspdocs");
  if ("error" in w) return w.error ?? "Not allowed.";
  const drumNo = String(f.drumNo ?? "").trim();
  const lengthM = Number(f.lengthM);
  if (!drumNo) return "Enter the drum no.";
  if (!Number.isFinite(lengthM) || lengthM <= 0 || lengthM > 5000) return "Enter the length in metres (more than 0, up to 5000).";
  const db = await actionDb();
  const line = await db.salesOffer.findUnique({ where: { offerNo_slno: { offerNo: f.offerNo, slno: Number(f.offerSlno) } }, select: { offerNo: true } });
  if (!line) return "Unknown offer line.";
  if (await db.packingDrum.findUnique({ where: { offerNo_offerSlno_drumNo: { offerNo: f.offerNo, offerSlno: Number(f.offerSlno), drumNo } } })) return `Drum ${drumNo} is already on this packing list.`;
  await db.$transaction(async (tx) => {
    const d = await tx.packingDrum.create({ data: { offerNo: f.offerNo, offerSlno: Number(f.offerSlno), drumNo, lengthM, enteredBy: w.me.email } });
    await tx.factoryChange.create({ data: { by: w.me.email, tbl: "packing_drums", key: String(d.id), action: "add", detail: { offerNo: f.offerNo, offerSlno: f.offerSlno, drumNo, lengthM } } });
  });
  changed();
  return null;
}

export async function removeDrum(id: number): Promise<string | null> {
  const w = await who("inspdocs");
  if ("error" in w) return w.error ?? "Not allowed.";
  const db = await actionDb();
  const d = await db.packingDrum.findUnique({ where: { id: Number(id) } });
  if (!d) return null;
  await db.$transaction([
    db.packingDrum.delete({ where: { id: d.id } }),
    db.factoryChange.create({ data: { by: w.me.email, tbl: "packing_drums", key: String(d.id), action: "remove", detail: { offerNo: d.offerNo, offerSlno: d.offerSlno, drumNo: d.drumNo, lengthM: d.lengthM } } }),
  ]);
  changed();
  return null;
}

export type VisitStep = "schedule" | "start" | "complete" | "not came" | "report received" | "report entered";

/**
 * The inspection of an offer, step by step: schedule (date), started, completed, inspector did not come (moved to the
 * next day), report received, report entered. Logged.
 */
export async function visitStep(offerNo: string, step: VisitStep, date?: string): Promise<string | null> {
  const w = await who("inspdocs");
  if ("error" in w) return w.error ?? "Not allowed.";
  const db = await actionDb();
  const lines = await db.salesOffer.findMany({ where: { offerNo }, select: { proposeDate: true } });
  if (!lines.length) return `${offerNo} is not an offer in the ERP copy.`;
  const old = await db.inspectionVisit.findUnique({ where: { offerNo } });
  const today = plantToday();
  const proposed = lines.map((l) => l.proposeDate?.toISOString().slice(0, 10)).filter(Boolean).sort()[0] ?? today;
  const base = old ? { scheduledOn: old.scheduledOn.toISOString().slice(0, 10) } : { scheduledOn: proposed };
  const day = isDay(date) ? date : today;
  let data: Record<string, unknown>;
  switch (step) {
    case "schedule":
      if (!isDay(date)) return "Pick the inspection date.";
      data = { scheduledOn: date, status: "scheduled" };
      break;
    case "start":
      data = { status: "ongoing", startedAt: new Date() };
      break;
    case "complete":
      data = { status: "completed", completedAt: new Date() };
      break;
    case "not came":
      data = { status: "scheduled", scheduledOn: addDays(base.scheduledOn, 1), note: `Inspector did not come on ${base.scheduledOn}: moved to the next day` };
      break;
    case "report received":
      data = { reportReceivedOn: day };
      break;
    case "report entered":
      data = { reportEnteredOn: day };
      break;
    default:
      return "Unknown step.";
  }
  const toDate = (v: unknown) => (typeof v === "string" && isDay(v) ? new Date(`${v}T00:00:00Z`) : v);
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toDate(v)]));
  await db.$transaction([
    db.inspectionVisit.upsert({
      where: { offerNo },
      create: { offerNo, scheduledOn: new Date(`${base.scheduledOn}T00:00:00Z`), status: "scheduled", updatedBy: w.me.email, ...fields },
      update: { ...fields, updatedBy: w.me.email, updatedAt: new Date() },
    }),
    db.factoryChange.create({ data: { by: w.me.email, tbl: "inspection_visits", key: offerNo, action: old ? "edit" : "add", detail: { step, ...data } } }),
  ]);
  changed();
  return null;
}
