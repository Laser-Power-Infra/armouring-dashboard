"use client";

import { SortTable, type SortColumn } from "@/components/ui/sort-table";

type Row = Record<string, string | number | null>;

/** Open ERP offers against the material there by their inspection date; a WhatsApp message to the account holder where it is short. */
export function ReadinessTable({ columns, rows }: { columns: SortColumn[]; rows: Row[] }) {
  return (
    <SortTable
      fit
      label="Offers vs readiness"
      columns={columns}
      rows={rows}
      rowKey="key"
      defaultSort={{ key: "inspectionOn", dir: "asc" }}
      empty="No offer raised in the ERP yet."
      action={{
        label: "Tell account holder",
        render: (r) =>
          r.waLink ? (
            <a href={String(r.waLink)} target="_blank" rel="noreferrer" className="text-label font-medium text-primary underline-offset-2 hover:underline">
              WhatsApp{r.waTo ? "" : " (pick contact)"}
            </a>
          ) : null,
      }}
    />
  );
}
