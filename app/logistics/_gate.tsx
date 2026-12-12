import type { ReactNode } from "react";
import { Empty } from "@/components/ui/feedback";
import { db } from "@/lib/db";
import { lastLogisticsSync } from "@/lib/tender/sync/logistics";

// laser-tender app/logistics/page.tsx:52-54: the rules every logistics page follows.
const NOTE =
  "ERP and truck requirement sheet as last synced (read only). Laser books on FOR or freight in price; customer on EX without freight; a requisition means Laser is booking. " +
  "Truck needed = requisition date, else due date (Sundays and Laser holidays skipped; in-transit days not in any feed yet). Book by = the working day before. " +
  "Gaps go to: requisition by, then Nilanjana, then Puja. Shown here only; nothing is sent.";

/** A logistics page: the rules note, then its table; until the ERP copy has run once, a note instead (laser-tender app/logistics/page.tsx:66-67). */
export async function LogisticsGate({ children }: { children: ReactNode }) {
  const synced = await lastLogisticsSync(db);
  return (
    <>
      <p className="max-w-4xl text-label text-ink-2">{NOTE}</p>
      {synced ? children : <Empty>No logistics data yet: run the logistics sync (the daily job also does it), then reload this page.</Empty>}
    </>
  );
}
