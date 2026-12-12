import { getTableEnv } from "@/lib/dashboard/data";
import { clientColumns, TABLES, withColumns, type TableDef, type TableName } from "@/lib/tables/defs";
import { defaultParams, parseTableParams, type TableParams } from "@/lib/tables/params";
import { fetchRows } from "@/lib/tables/query";
import { life } from "@/lib/cached";
import { ServerDataTable, type EditSpec, type ServerDataTableProps, type StartView } from "./server-data-table";

type Which = { name: TableName } | { def: TableDef };
export type TableOptions = Which & {
  machineCode: string;
  /** One order / item / lot the list belongs to: `scope.key` in the definition. */
  scopeKey?: string;
  /** Column key -> values the table opens filtered on (e.g. from ?status=). */
  initialFilters?: Record<string, string[]>;
  initialSearch?: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  /** Plant for `href` links; defaults to machineCode lower-cased. */
  plant?: string;
  /** A row click opens `${path}/<row[key]>`. */
  rowLink?: { path: string; key: string };
};

/** Page 1 of a TABLES table for one starting view: the same for every viewer, so it is cached until the data changes. */
async function firstPage(name: TableName, query: string) {
  "use cache: remote";
  life();
  const def: TableDef = await withColumns(TABLES[name]);
  const p = parseTableParams(def, new URLSearchParams(query));
  return fetchRows(def, p, await getTableEnv(p.machine));
}

/**
 * The starting view as a request would send it, checked by the same whitelist (page URLs are reader input).
 * An invalid start is dropped rather than failing the page.
 */
function startQuery(def: TableDef, o: TableOptions): { query: string; params: TableParams } {
  const sp = new URLSearchParams({ machine: o.machineCode });
  if (o.scopeKey) sp.set("key", o.scopeKey);
  if (o.initialSearch) sp.set("q", o.initialSearch);
  if (o.initialSort) {
    sp.set("sort", o.initialSort.key);
    sp.set("dir", o.initialSort.dir);
  }
  for (const [k, values] of Object.entries(o.initialFilters ?? {})) for (const v of values) sp.append(`f.${k}`, v);
  try {
    return { query: sp.toString(), params: parseTableParams(def, sp) };
  } catch {
    const base = defaultParams(def, o.machineCode.toUpperCase(), o.scopeKey ?? "");
    const plain = new URLSearchParams({ machine: o.machineCode });
    if (o.scopeKey) plain.set("key", o.scopeKey);
    return { query: plain.toString(), params: base };
  }
}

/** The serialisable props of a ServerDataTable, page 1 included: for a page's own "use client" wrapper with custom cells. */
export async function tableProps(o: TableOptions): Promise<ServerDataTableProps> {
  const def: TableDef = await withColumns("def" in o ? o.def : TABLES[o.name]);
  const { query, params } = startQuery(def, o);
  const initial = "def" in o ? await fetchRows(def, params, await getTableEnv(params.machine)) : await firstPage(o.name, query);
  const start: StartView = { q: params.q, sort: params.sort, dir: params.dir, filters: params.filters };
  return {
    table: def.name,
    machine: params.machine,
    title: def.title,
    columns: clientColumns(def),
    initial,
    defaultSort: def.defaultSort,
    defaultSize: def.defaultSize,
    version: new Date().toISOString(),
    scopeKey: params.key,
    start,
    plant: o.plant ?? o.machineCode.toLowerCase(),
    ...(o.rowLink && { rowLink: o.rowLink }),
  };
}

/**
 * One of the dashboard's tables (lib/tables/defs.ts). Page 1 is rendered here on the server with the same query the
 * browser later calls, so the table arrives filled; from then on the browser asks /api/tables for one page at a time.
 * `def` instead of `name`: a table outside TABLES (an SFG table), read uncached; its API access goes through `extra`.
 */
export async function ServerTable({ edit, ...o }: TableOptions & { edit?: EditSpec }) {
  const props = await tableProps(o);
  return <ServerDataTable key={`${props.table}:${props.machine}`} {...props} edit={edit} />;
}
