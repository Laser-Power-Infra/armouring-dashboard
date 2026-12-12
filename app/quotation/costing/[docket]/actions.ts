"use server";

import { auth } from "@/auth";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { draftCosting, saveTypedInputs, type TypedInputs } from "@/lib/tender/costing/run";
import { readBands, saveBands } from "@/lib/tender/costing/profit-band";

// laser-tender actions/costing.ts: the draft run, the typed costing inputs and the profit limits – the admin only there, here
// can(user, "edit.settings") (the admin role). Actor = the signed-in user's email.
type Result = { success: boolean; error?: string };
const message = (err: unknown) => (err instanceof Error ? err.message : "An unexpected server error occurred.");
/** IST calendar day, YYYY-MM-DD (laser-tender used the server's local day, which was IST). */
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

async function admin() {
  const user = (await auth())?.user;
  if (!user?.email) throw new Error("Sign in first.");
  if (!can(user, "edit.settings")) throw new Error(NO_PERMISSION("edit.settings"));
  return { ...user, email: user.email };
}

// laser-tender actions/costing.ts:10
export async function runDraftCosting(docketNo: string): Promise<Result & { revision?: number }> {
  try {
    const user = await admin();
    const res = await draftCosting(prismaDb(db), docketNo.trim(), user.email, istToday());
    changed();
    return { success: true, revision: res.revision };
  } catch (err) {
    console.error("[DraftCosting] Error:", err);
    return { success: false, error: message(err) };
  }
}

// laser-tender actions/costing.ts:63
export async function saveCostingInputs(docketNo: string, itemId: string, v: Omit<TypedInputs, "updated_by">): Promise<Result> {
  try {
    const user = await admin();
    if (!/^\d+$/.test(itemId)) throw new Error("Unknown item");
    await saveTypedInputs(prismaDb(db), itemId, v, user.email);
    await logUsage(user, { kind: "edit", screen: `/quotation/costing/${docketNo}`, what: `costing_item_input:${itemId}`, field: "inputs", old: null, new: v });
    changed();
    return { success: true };
  } catch (err) {
    console.error("[CostingInputs] Error:", err);
    return { success: false, error: message(err) };
  }
}

// laser-tender actions/costing.ts:81 – writes flow_rules.va, the limits Business Flow reads too
export async function saveProfitBands(docketNo: string, greenPct: number, amberPct: number): Promise<Result> {
  try {
    const user = await admin();
    const d = prismaDb(db);
    const old = await readBands(d);
    await saveBands(d, greenPct, amberPct, user.email);
    await logUsage(user, { kind: "edit", screen: `/quotation/costing/${docketNo}`, what: "setting:flow_rules", field: "va", old: { okPct: old.green * 100, reviewPct: old.amber * 100 }, new: { okPct: greenPct, reviewPct: amberPct } });
    changed();
    return { success: true };
  } catch (err) {
    return { success: false, error: message(err) };
  }
}
