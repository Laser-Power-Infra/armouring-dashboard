"use client";

import Link from "next/link";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";

/** ERP vs Grid per machine; a machine opens the day-by-day table filtered on it. */
export function CheckTable({ props }: { props: ServerDataTableProps }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        name: (r) => (
          <Link href={{ query: { m: String(r.name) }, hash: "days" }} className="font-medium text-accent-ink hover:underline">
            {String(r.name)}
          </Link>
        ),
      }}
    />
  );
}
