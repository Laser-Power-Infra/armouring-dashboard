"use server";
import { changed } from "@/lib/cached";
import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { syncAll } from "@/lib/dhulagori/sync";
import { plantData } from "@/lib/dhulagori/data";
import { BASES } from "@/lib/dhulagori/capacity";

/** Only the MD (admin) confirms machines and changes rules. Returns who did it, for the record. */
async function md() {
  const s = await auth();
  if (s?.user?.role !== "admin") throw new Error("Only the MD (admin) can do this");
  return s.user.name || s.user.email || s.user.id;
}

export async function syncNow() {
  await md();
  await syncAll(db);
  changed();
}

const confirmSchema = z.object({
  machine: z.string().min(1).max(20),
  um: z.string().min(1).max(30),
  // normal / best = take that ERP figure; custom = the MD's own value; withdraw = back to "not confirmed".
  basis: z.enum(["normal", "best", "custom", "withdraw"]),
  value: z.coerce.number().positive().max(1e9).optional(),
  note: z.string().trim().min(1, "Give the reason").max(500),
});

/** The MD confirms a machine's capacity with his own figure and reason, or withdraws it. Always a new row: the old ones are the history. */
export async function confirmMachine(form: FormData) {
  const by = await md();
  const p = confirmSchema.parse(Object.fromEntries([...form].filter(([, v]) => v !== "")));
  const c = (await plantData()).machines.find((x) => x.code === p.machine)?.caps.find((x) => x.um === p.um);
  if (!c) throw new Error("Machine not found in the current data");
  const withdraw = p.basis === "withdraw";
  // With not enough data there is no ERP figure to take: only a value entered by hand.
  const basis = withdraw ? null : !c.cap.enough ? "entered" : p.basis;
  const value = withdraw ? null : basis === "normal" ? c.normal : basis === "best" ? (c.cap.best?.qty ?? null) : (p.value ?? null);
  if (!withdraw && !value) throw new Error("Enter the capacity per working day");
  await db.dgMachineConfirm.create({
    // figures: the ERP estimate exactly as the MD saw it, so the value he replaced stays on record.
    data: { machine: p.machine, um: p.um, confirmed: !withdraw, value, basis, figures: JSON.parse(JSON.stringify({ ...c.cap, normal: c.normal })), note: p.note, by },
  });
  changed();
}

const settingSchema = z.object({ months: z.coerce.number().int().min(1).max(24), minDays: z.coerce.number().int().min(1).max(200), basis: z.enum(BASES), reason: z.string().trim().min(1).max(500) });

/** The rule inputs of the estimate (window, minimum working days, what "normal" means). A new row each time; the latest is in force. */
export async function saveSettings(form: FormData) {
  const by = await md();
  await db.dgCapacitySetting.create({ data: { ...settingSchema.parse(Object.fromEntries(form)), by } });
  changed();
}
