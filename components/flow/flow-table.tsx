"use client";

import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { DocsLink, LanLink, TenderKitLink } from "./lan-link";

type Value = string | number | null;

/**
 * A Business Flow list: the app's client-side sorted / searched / filtered table, with each row's way into the office
 * LAN app it came from ("Open in terminal" / "Open in tender dashboard") as the last column.
 */
export function FlowTable({
  label,
  columns,
  rows,
  rowKey,
  lan,
  defaultSort,
  initialFilters,
  empty,
}: {
  label: string;
  columns: SortColumn[];
  rows: Record<string, Value>[];
  rowKey: string;
  /** Which LAN app, which row field holds the number to search there; docsKey / kitKey: the row fields for the office-server documents and tender kit links. */
  lan?: { app: "terminal" | "tenders"; numberKey: string; docsKey?: string; kitKey?: string };
  defaultSort?: { key: string; dir: "asc" | "desc" };
  initialFilters?: Record<string, string>;
  empty?: string;
}) {
  return (
    <SortTable
      // A new start (from a link's ?filter) remounts the table, so the filter shows.
      key={JSON.stringify(initialFilters ?? {})}
      label={label}
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      defaultSort={defaultSort}
      initialFilters={initialFilters}
      empty={empty}
      action={
        lan
          ? {
              label: "Office network (LAN)",
              render: (r) => (
                <span className="flex flex-col gap-0.5">
                  <LanLink app={lan.app} number={r[lan.numberKey] == null ? null : String(r[lan.numberKey])} />
                  {lan.docsKey && r[lan.docsKey] != null && r[lan.docsKey] !== "" && <DocsLink chainKey={String(r[lan.docsKey])} />}
                  {lan.kitKey && r[lan.kitKey] != null && r[lan.kitKey] !== "" && <TenderKitLink tender={String(r[lan.kitKey])} />}
                </span>
              ),
            }
          : undefined
      }
    />
  );
}
