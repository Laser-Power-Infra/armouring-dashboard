"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { CheckEdit } from "../_parts";

/** The factory-is-checks table; with the "rules" right, a measured check's limit is edited in its row. */
export function CheckTable({ table, mayEdit }: { table: ServerDataTableProps; mayEdit: boolean }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={
        mayEdit
          ? { header: "", width: 280, cell: (r) => (r.kind === "ok" ? null : <CheckEdit id={Number(r.id)} limit={typeof r.limit === "number" ? r.limit : null} active={r.active === true} />) }
          : undefined
      }
    />
  );
}
