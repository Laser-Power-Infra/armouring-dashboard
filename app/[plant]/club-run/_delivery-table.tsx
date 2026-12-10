"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { CustomerDate } from "./_controls";

/** Expected delivery plan: the MD types customer dates in the table; gap and moved read as words, not colour alone. */
export function DeliveryTable({ props, isMd }: { props: ServerDataTableProps; isMd: boolean }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        moved: (r) => {
          const n = Number(r.moved);
          return !n ? <span className="text-ink-3">–</span> : <span className={n > 0 ? "text-bad" : "text-good"}>{n > 0 ? `↓ ${n}d later` : `↑ ${-n}d earlier`}</span>;
        },
        // Its colour is in the On time column.
        gap: (r) => (r.gap === null ? <span className="text-ink-3">–</span> : Number(r.gap) <= 0 ? `${-Number(r.gap)}d early` : `${Number(r.gap)}d late`),
        ...(isMd ? { customerDate: (r) => <CustomerDate key={`${r.prodOrder}:${r.customerDate}`} prodOrder={String(r.prodOrder)} value={(r.customerDate as string | null) ?? null} /> } : {}),
      }}
    />
  );
}
