"use client";

import Link from "next/link";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Dash } from "@/components/table/ui";
import type { Row } from "@/lib/tables/shared";

const LINK = "font-medium text-accent-ink hover:underline";

/**
 * A factory table whose cells link where a fixed column `href` cannot: `links` maps a column to
 * - a column key holding the row's target: "https://…" opens in a new tab, "/factory/…" is a page of this plant; or
 * - a plant path ("/factory/orders") that each comma-separated value of the cell links into.
 */
export function LinkTable({ links, ...props }: ServerDataTableProps & { links: Record<string, string> }) {
  const plant = props.plant ?? props.machine.toLowerCase();
  const cells = Object.fromEntries(Object.entries(links).map(([col, to]) => [col, (row: Row) => <Linked text={row[col]} to={to} row={row} plant={plant} />]));
  return <ServerDataTable key={`${props.table}:${props.machine}:${props.scopeKey ?? ""}`} {...props} cells={cells} />;
}

function Linked({ text, to, row, plant }: { text: Row[string]; to: string; row: Row; plant: string }) {
  if (text === null || text === "") return <Dash />;
  if (to.startsWith("/"))
    return (
      <span className="flex flex-wrap gap-x-2">
        {String(text)
          .split(", ")
          .map((v) => (
            <Link key={v} href={`/${plant}${to}/${encodeURIComponent(v)}`} className={LINK}>
              {v}
            </Link>
          ))}
      </span>
    );
  const target = String(row[to] ?? "");
  if (!target) return <>{String(text)}</>;
  if (target.startsWith("/"))
    return (
      <Link href={`/${plant}${target}`} className={LINK}>
        {String(text)}
      </Link>
    );
  return (
    <a href={target} target="_blank" rel="noreferrer noopener" className={LINK}>
      {String(text)}
    </a>
  );
}
