"use client";

import Link from "next/link";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { PATH } from "./shared";

/** The quotations, each number opening its full calculation (?id=), as laser's page. */
export function QuotesTable({ props }: { props: ServerDataTableProps }) {
  return <ServerDataTable {...props} cells={{ id: (r) => <Link href={`${PATH}?id=${r.id}`} className="text-primary underline">{String(r.id)}</Link> }} />;
}
