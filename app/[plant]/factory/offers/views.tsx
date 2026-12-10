"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { OfferLinesTable } from "./lines-table";
import { RaisedTable } from "./raised-table";
import { ContractsTable } from "./contracts-table";
import { ReadinessTable } from "./readiness-table";

export type ViewKey = "contracts" | "lines" | "prod-orders" | "raised" | "readiness";

/** The list of the Offers view picked in the sidebar (?view=). */
export function OfferView({ view, table, canEditLines, today }: { view: ViewKey; table: ServerDataTableProps; canEditLines: boolean; today: string }) {
  if (view === "lines") return <OfferLinesTable table={table} canEdit={canEditLines} today={today} />;
  if (view === "raised") return <RaisedTable table={table} canEdit={canEditLines} />;
  if (view === "readiness") return <ReadinessTable table={table} />;
  if (view === "contracts") return <ContractsTable table={table} canEdit={canEditLines} />;
  return <ServerDataTable {...table} />;
}
