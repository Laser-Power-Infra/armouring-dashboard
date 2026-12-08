"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { cancelOffer } from "./actions";

type Row = Record<string, string | number | null>;

/** Offers raised from the app, with Cancel on the ones still waiting for the ERP. */
export function RaisedTable({ columns, rows, canEdit }: { columns: SortColumn[]; rows: Row[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <SortTable
      fit
      label="Offers raised in the app"
      columns={columns}
      rows={rows}
      rowKey="key"
      defaultSort={{ key: "raisedAt", dir: "desc" }}
      empty="No offer raised from the app yet."
      action={{
        label: "",
        render: (r) =>
          canEdit && r.status === "Waiting for ERP" ? (
            <Button variant="quiet" loading={pending} className="h-8 px-1" onClick={() => start(async () => { const e = await cancelOffer(Number(r.key)); if (!e) router.refresh(); })}>
              Cancel
            </Button>
          ) : null,
      }}
    />
  );
}
