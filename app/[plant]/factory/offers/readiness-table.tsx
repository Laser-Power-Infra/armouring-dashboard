"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { dayOr, NOT_COVERED } from "./cells";

const CELLS = {
  inspectionOn: dayOr("inspectionOn", "Not given"),
  // Done ones are not checked: no expected date.
  readyBy: dayOr("readyBy", (r) => (r.status === "Inspection done" ? null : NOT_COVERED)),
};

/** Open ERP offers against the material there by their inspection date; a WhatsApp message to the account holder where it is short. */
export function ReadinessTable({ table }: { table: ServerDataTableProps }) {
  return (
    <ServerDataTable
      {...table}
      cells={CELLS}
      rowActions={{
        header: "Tell account holder",
        width: 170,
        cell: (r) =>
          r.waLink ? (
            <a href={String(r.waLink)} target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
              WhatsApp{r.waTo ? "" : " (pick contact)"}
            </a>
          ) : null,
      }}
    />
  );
}
