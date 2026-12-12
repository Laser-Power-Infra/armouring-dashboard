"use server";

// Drum purchase actions (guide 6.2, phase 2). Every change is logged in dp_changes with who and when (section 8).
// Approval: Sanjay or Sambhu for now (Puja 12-Dec-26), named by email in the settings, or anyone with the MD's
// "approve" right. Indents are raised by the system from the plan, never by hand (Puja 12-Dec-26: lib/drum-purchase/auto.ts);
// plan-backed ones need one click, an imported one above the plan needs a reason.
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { loadBoard, dpSettings } from "@/lib/drum-purchase/data";
import { AUTO_SOURCE } from "@/lib/drum-purchase/auto";
import { DP_SETTINGS, withDefaults, type DpPlant } from "@/lib/drum-purchase/settings";

const db = () => dbFor("kgp");
const who = async () => {
  const user = (await auth())?.user;
  return user ? { user, email: user.email ?? user.name ?? "signed-in user" } : null;
};
const log = (by: string, tbl: string, key: string, field: string, oldValue: unknown, newValue: unknown) =>
  db().dpChange.create({ data: { by, tbl, key, field, oldValue: oldValue == null ? null : String(oldValue), newValue: newValue == null ? null : String(newValue) } });

async function mayApprove() {
  const me = await who();
  if (!me) return null;
  const s = await dpSettings();
  return can(me.user, "approve") || s.approvers.map((a) => a.toLowerCase()).includes(me.email.toLowerCase()) ? me : null;
}

/** Approve or cancel an open requisition. An extra one (above the current plan) needs a reason to be approved. */
export async function decideRequisition(reqNo: number, decision: "APPROVED" | "CANCELLED", reason: string): Promise<string | null> {
  const me = await mayApprove();
  if (!me) return "Only the approvers (Sanjay, Sambhu) or the MD can approve.";
  const r = await db().dpRequisition.findUnique({ where: { reqNo: Number(reqNo) } });
  if (!r) return "No such requisition.";
  if (r.status === "CLOSED") return "This requisition is closed.";
  const backed = r.source === AUTO_SOURCE || ((await loadBoard(r.plant as DpPlant)).backed.get(r.reqNo) ?? false);
  const why = String(reason ?? "").trim();
  if (decision === "APPROVED" && !backed && !why) return "This requisition is above the current plan: give a reason to approve it.";
  await db().dpRequisition.update({ where: { reqNo: r.reqNo }, data: { approval: decision, approvedBy: me.email, approvedAt: new Date(), planBacked: backed, reason: why || r.reason, status: r.status ?? (decision === "APPROVED" ? "PENDING" : null) } });
  await log(me.email, "requisition", String(r.reqNo), "approval", r.approval, `${decision}${why ? ` – ${why}` : ""}`);
  changed();
  return null;
}

export type RuleForm = { vendor: string; itemGroup: string; plant: string; priority: string; speed: string; leadDays: string; perQty: string; capPerDay: string; moq: string; moqUnit: string; note: string };

/** Add or change one row of the vendor / delivery-time master (Puja 12-Dec-26: per supplier and item, per plant). */
export async function saveVendorRule(f: RuleForm): Promise<string | null> {
  const me = await who();
  if (!me) return "Sign in to change the master.";
  if (!can(me.user, "edit.settings") && !(await mayApprove())) return "Only the approvers or settings editors can change the master.";
  const vendor = String(f.vendor ?? "").trim();
  const itemGroup = String(f.itemGroup ?? "").trim();
  const plant = f.plant === "dhulagori" ? "dhulagori" : f.plant === "kgp" ? "kgp" : null;
  if (!vendor || !itemGroup || !plant) return "Give the vendor, the item and the plant.";
  const n = (v: string) => (String(v ?? "").trim() === "" ? null : Number(v));
  const nums = { leadDays: n(f.leadDays), perQty: n(f.perQty), capPerDay: n(f.capPerDay), moq: n(f.moq), priority: n(f.priority) ?? 1 };
  if (Object.values(nums).some((x) => x !== null && !(Number.isFinite(x) && x >= 0))) return "Numbers must be 0 or more.";
  const data = { ...nums, speed: f.speed === "fast" || f.speed === "slow" ? f.speed : null, moqUnit: String(f.moqUnit ?? "").trim() || null, note: String(f.note ?? "").trim() || null, updatedBy: me.email };
  const was = await db().dpVendorRule.findUnique({ where: { vendor_itemGroup_plant: { vendor, itemGroup, plant } } });
  await db().dpVendor.upsert({ where: { name: vendor }, create: { name: vendor }, update: {} });
  await db().dpVendorRule.upsert({ where: { vendor_itemGroup_plant: { vendor, itemGroup, plant } }, create: { vendor, itemGroup, plant, ...data }, update: data });
  await log(me.email, "vendor_rule", `${vendor}|${itemGroup}|${plant}`, was ? "changed" : "added", was ? JSON.stringify({ leadDays: was.leadDays, perQty: was.perQty, moq: was.moq }) : null, JSON.stringify(nums));
  changed();
  return null;
}

export type SettingsForm = { readyByCableDays: string; readyByRaccoonDays: string; battenCftPerDay: string; assemblyKgp: string; assemblyPp: string; receiveDays: string; flangeDays: string; flangePerQty: string; graceDays: string; approvers: string };

/** The drum purchase settings (ready-by days, batten fitting, assembly days, default delivery time, grace, approvers). */
export async function saveSettings(f: SettingsForm): Promise<string | null> {
  const me = await who();
  if (!me || !can(me.user, "edit.settings")) return "Only settings editors can change these.";
  const n = (v: string) => Number(v);
  const vals = [f.readyByCableDays, f.readyByRaccoonDays, f.battenCftPerDay, f.assemblyKgp, f.assemblyPp, f.receiveDays, f.flangeDays, f.graceDays].map(n);
  if (vals.some((x) => !(Number.isFinite(x) && x >= 0)) || n(f.battenCftPerDay) <= 0) return "Every value must be a number of 0 or more (CFT per day above 0).";
  const old = await dpSettings();
  const next = withDefaults({
    ...old, readyByCableDays: n(f.readyByCableDays), readyByRaccoonDays: n(f.readyByRaccoonDays), battenCftPerDay: n(f.battenCftPerDay), receiveDays: n(f.receiveDays), graceDays: n(f.graceDays),
    assemblyDays: { kgp: n(f.assemblyKgp), dhulagori: n(f.assemblyPp) },
    defaultLead: { ...old.defaultLead, flange: { days: n(f.flangeDays), perQty: String(f.flangePerQty ?? "").trim() ? n(f.flangePerQty) : null } },
    approvers: String(f.approvers ?? "").split(/[,\s]+/).map((a) => a.trim()).filter((a) => a.includes("@")),
  });
  await db().setting.upsert({ where: { key: DP_SETTINGS }, create: { key: DP_SETTINGS, value: next, updatedBy: me.email }, update: { value: next, updatedBy: me.email } });
  await log(me.email, "settings", DP_SETTINGS, "changed", JSON.stringify(old), JSON.stringify(next));
  changed();
  return null;
}
