"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { dateTime } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";
import { cancelOffer } from "./actions";

const CELLS = { raisedAt: (r: Row) => (r.raisedAt ? dateTime(new Date(String(r.raisedAt))) : "") };

/** Offers raised from the app, with Cancel on the ones still waiting for the ERP. */
export function RaisedTable({ table, canEdit }: { table: ServerDataTableProps; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ServerDataTable
      {...table}
      cells={CELLS}
      rowActions={{
        header: "",
        width: 100,
        cell: (r) =>
          canEdit && r.status === "Waiting for ERP" ? (
            <Button variant="quiet" loading={pending} className="h-8 px-1" onClick={() => start(async () => { const e = await cancelOffer(Number(r.key)); if (!e) router.refresh(); })}>
              Cancel
            </Button>
          ) : null,
      }}
    />
  );
}
