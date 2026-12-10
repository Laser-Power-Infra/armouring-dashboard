"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { DocsLink, LanLink, TenderKitLink } from "@/components/flow/lan-link";
import type { Row } from "@/lib/tables/shared";

/** A row's way into the office LAN app it came from; docsKey / kitKey: row fields for the office-server documents and tender kit. */
export type Lan = { app: "terminal" | "tenders"; numberKey: string; docsKey?: string; kitKey?: string };

const str = (v: Row[string] | undefined) => (v === null || v === undefined || v === "" ? null : String(v));
const link = "font-medium text-accent-ink hover:underline";

/**
 * A Business Flow table: the shared server-side table with the cells it cannot take from a definition, as plain options
 * (functions cannot come from the server). /flow is outside /[plant], so chain links are built here, not by `href`.
 */
export function FlowTable({
  props,
  chain = {},
  query,
  external = [],
  lan,
}: {
  props: ServerDataTableProps;
  /** Column -> the column whose value opens /flow/chain/<value> (usually itself). */
  chain?: Record<string, string>;
  /** The column whose value opens `${path}?${param}=<value>`. */
  query?: { column: string; path: string; param: string };
  /** Columns holding an http(s) link, shown as "Open mail ↗". */
  external?: string[];
  lan?: Lan;
}) {
  const cells: Record<string, (row: Row) => ReactNode> = {};
  for (const [col, keyCol] of Object.entries(chain))
    cells[col] = (r) => {
      const v = str(r[col]);
      const to = str(r[keyCol]);
      return v && to ? (
        <Link href={`/flow/chain/${encodeURIComponent(to)}`} className={link}>
          {v}
        </Link>
      ) : (
        (v ?? "–")
      );
    };
  if (query)
    cells[query.column] = (r) => {
      const v = str(r[query.column]);
      return v ? (
        <Link href={`${query.path}?${query.param}=${encodeURIComponent(v)}`} className={link}>
          {v}
        </Link>
      ) : (
        "–"
      );
    };
  for (const col of external)
    cells[col] = (r) => {
      const v = str(r[col]);
      return v ? (
        <a href={v} target="_blank" rel="noopener noreferrer" className={`whitespace-nowrap ${link}`}>
          Open mail ↗
        </a>
      ) : (
        "–"
      );
    };
  const rowActions = lan && {
    header: "Office network (LAN)",
    cell: (r: Row) => (
      <span className="flex flex-col gap-0.5">
        <LanLink app={lan.app} number={str(r[lan.numberKey])} />
        {lan.docsKey && str(r[lan.docsKey]) && <DocsLink chainKey={str(r[lan.docsKey])!} />}
        {lan.kitKey && str(r[lan.kitKey]) && <TenderKitLink tender={str(r[lan.kitKey])!} />}
      </span>
    ),
  };
  // A new view (period, tab, filter from a link) remounts the table, so it opens on that view.
  return <ServerDataTable key={`${props.table}|${props.scopeKey}|${JSON.stringify(props.start)}`} {...props} cells={cells} rowActions={rowActions} />;
}
