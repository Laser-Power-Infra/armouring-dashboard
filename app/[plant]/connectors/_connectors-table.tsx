"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { dateTime } from "@/lib/format";

/** The sheets the sync reads: each name opens its sheet; last refreshed with its day. */
export function ConnectorsTable({ props }: { props: ServerDataTableProps }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        name: (r) => (
          <a href={String(r.href)} target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
            {String(r.name)}
          </a>
        ),
        at: (r) => (r.at ? dateTime(new Date(String(r.at))) : <span className="text-ink-3">Not read yet</span>),
      }}
    />
  );
}
