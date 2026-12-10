"use client";

import Link from "next/link";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { dateTime } from "@/lib/format";

/** The SFG tables the sync copied; a title opens that table. */
export function SourcesTable({ props, plant }: { props: ServerDataTableProps; plant: string }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        title: (r) => (
          <Link href={`/${plant}/sfg?t=${encodeURIComponent(String(r.name))}`} className="font-medium text-accent-ink hover:underline">
            {String(r.title)}
          </Link>
        ),
        fileAt: (r) => (r.fileAt ? dateTime(new Date(String(r.fileAt))) : "–"),
      }}
    />
  );
}
