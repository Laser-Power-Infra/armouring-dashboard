import { createHash, timingSafeEqual } from "node:crypto";
import { changedOutside } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { plantToday } from "@/lib/club/load";
import { syncDrumStock } from "@/lib/drum-purchase/erp-stock";
import { syncDrumProduction } from "@/lib/drum-purchase/production";
import { raiseAllAutoIndents } from "@/lib/drum-purchase/auto";
import { sendFlagMail } from "@/lib/drum-purchase/flag-mail";

// Drum purchase job (Puja, 12-Dec-26), for the outside scheduler with Authorization: Bearer JOB_SECRET:
//   POST /api/jobs/drum-purchase             ERP stock + drum production movements (SFG Data API, LAN, read only), then
//                                            the system drum indents (raised / updated / withdrawn, sent for approval).
//   POST /api/jobs/drum-purchase?mail=weekly the same, then the weekly consolidated mail of production-entry flags to the
//                                            settings' flagMailTo (MD, Sambhu); sends at most once in 6 days.
//   GET  ...?mail=preview                    the mail that would go now, not sent. GET without it: credential probe.
export const maxDuration = 300;

const hash = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (new URL(req.url).searchParams.get("mail") !== "preview") return Response.json({ ok: true, auth: "ok" });
  return Response.json({ ok: true, preview: await sendFlagMail({ today: plantToday(), dryRun: true }) });
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const base = process.env.SFG_DATA_API_URL?.replace(/\/?$/, "/");
  const results: { step: string; ok: boolean; detail: unknown }[] = [];
  const step = async (name: string, f: () => Promise<unknown>) => {
    try {
      results.push({ step: name, ok: true, detail: await f() });
    } catch (e) {
      results.push({ step: name, ok: false, detail: (e as Error).message });
    }
  };
  if (base) {
    await step("erp stock", () => syncDrumStock(dbFor("kgp"), base));
    await step("drum production", () => syncDrumProduction(dbFor("kgp"), base));
  } else results.push({ step: "erp", ok: false, detail: "SFG_DATA_API_URL not set: ERP not read, last snapshot used" });
  await step("system indents", () => raiseAllAutoIndents());
  if (new URL(req.url).searchParams.get("mail") === "weekly") await step("weekly mail", () => sendFlagMail({ today: plantToday() }));
  changedOutside();
  const ok = results.every((r) => r.ok);
  return Response.json({ ok, results }, { status: ok ? 200 : 500 });
}
