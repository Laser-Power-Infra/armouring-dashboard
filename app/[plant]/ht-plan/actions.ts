"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { dbFor } from "@/lib/db";
import { PP_HT_ALL_LOTS } from "@/lib/dhulagori/ht-plan";

/**
 * I6 (MD 11-Dec-26): the plan takes only lots ticked "Approved by MD", unless the MD says to include the others. Only
 * the MD (admin) can switch it, with the reason; it never ticks a lot (B6).
 */
export async function setHtAllLots(form: FormData) {
  const s = await auth();
  if (s?.user?.role !== "admin") throw new Error("Only the MD (admin) can do this");
  const p = z.object({ on: z.enum(["true", "false"]), reason: z.string().trim().min(1, "Give the reason").max(300) }).parse(Object.fromEntries(form));
  const value = { on: p.on === "true", reason: p.reason, by: s.user.name || s.user.email || s.user.id, at: new Date().toISOString() };
  await dbFor("dhulagori").setting.upsert({
    where: { key: PP_HT_ALL_LOTS },
    create: { key: PP_HT_ALL_LOTS, value, description: "HT plan: MD said to include lots not approved by MD (I6)", updatedBy: value.by },
    update: { value, updatedBy: value.by },
  });
  revalidatePath("/dhulagori/ht-plan");
}
