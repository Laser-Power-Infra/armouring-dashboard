import { createHash, timingSafeEqual } from "node:crypto";
import { changedOutside } from "@/lib/cached";
import { db, dbFor } from "@/lib/db";
import { syncBobbinLog } from "@/lib/factory/bobbin-log";
import { syncSpoolLots } from "@/lib/factory/spool-lots";
import { syncBobbinStatus } from "@/lib/factory/bobbin-status";
import { relinkBobbins } from "@/lib/factory/entry";
import { syncItems } from "@/lib/factory/items";
import { PLANTS, type PlantId } from "@/lib/plants";
import { recordNewProdOrders } from "@/lib/sales/delivery-data";
import { relinkAll } from "@/lib/mail/sync";
import { syncRmLedger, syncStageCosts } from "@/lib/factory/cost-sync";
import { syncMcBoms } from "@/lib/factory/mc-bom-sync";
import { syncSaleBills } from "@/lib/sales/sale-bills";
import { syncSales } from "@/lib/sales/sync";
import { syncPvSheet } from "@/lib/sales/pv-sheet";

// Scheduled copy of the sales chain (phase 1c) from the SFG Data API, the ERP item master and the Bobbin Log sheet,
// e.g. hourly from n8n. Kharagpur only, like the
// order mails. Read-only towards the ERP. After a good copy, order-copy mails are matched again, now also by PO no.
export const maxDuration = 300;

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Bearer JOB_SECRET, compared in constant time. No secret set = the job is closed. */
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export function GET(req: Request) {
  return authorized(req) ? Response.json({ ok: true, auth: "ok" }) : Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const r = await syncSales(db);
    const relinked = r.ok ? await relinkAll(db) : null;
    // MD R5: production orders seen for the first time get today as their issue date (delivery location due in 3 days).
    const newProdOrders = r.ok ? await recordNewProdOrders(db).catch(() => null) : null;
    // Phase 2: the ERP item master, for matching receipt lines, copied into every plant.
    const items = await Promise.all(
      (Object.keys(PLANTS) as PlantId[]).map((p) => syncItems(dbFor(p)).then((n) => ({ plant: p, ok: true, rows: n }), (e: Error) => ({ plant: p, ok: false, error: e.message }))),
    );
    // The spooling lots, Bobbin Status (counts, owned) and the Bobbin Log sheet (Kharagpur's spooling), then saved coils look for their bobbins' lots again.
    const spoolLots = await syncSpoolLots(db).then(
      (l) => ({ ok: true, ...l }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    const bobbinStatus = await syncBobbinStatus(db).then(
      (s) => ({ ok: true, ...s }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    const bobbins = await syncBobbinLog(db).then(
      async (b) => ({ ok: true, ...b, coilBobbinsLinked: await relinkBobbins(db) }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    // Invoices with their FO and dispatch, from the sale bill sheet, for the contracts just copied.
    const saleBills = await syncSaleBills(db).then(
      (s) => ({ ok: true, ...s }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    // The BOM fixed at MC stage (non-chain), its predefined chain BOMs, and changes since the last run.
    const mcBoms = await syncMcBoms(db).then(
      (m) => ({ ok: true, ...m }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    // FIFO ledger of the RM in the BOMs, then the RM cost of every stage that started since the last run, fixed for good.
    const costs = await syncRmLedger(db).then(
      async (l) => ({ ok: true, ...l, stages: await syncStageCosts(db) }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    // PV index (circular and provisional months), contract factors and date rules, for the favourable offer date.
    const pv = await syncPvSheet(db).then(
      (p) => ({ ok: true, ...p }),
      (e: Error) => ({ ok: false, error: e.message }),
    );
    changedOutside();
    return Response.json({ ...r, mailLinks: relinked, newProdOrders, items, spoolLots, bobbinStatus, bobbinLog: bobbins, saleBills, mcBoms, costs, pv }, { status: r.ok && items.every((i) => i.ok) && spoolLots.ok && bobbinStatus.ok && bobbins.ok && saleBills.ok && mcBoms.ok && costs.ok && pv.ok ? 200 : 502 });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
