import { z, ZodError } from "zod";
import { FILTER_KINDS, isTableName, TABLES, type TableDef } from "./defs.ts";
import { parseTableParams, requestText } from "./params.ts";
import type { fetchFacet, fetchRows, QueryEnv } from "./query.ts";

// The request handlers behind /api/tables, kept free of Next so they run in plain tests.
// The dashboard is readable without login, and these return only what it already shows.

export type TableDeps = {
  env: () => Promise<QueryEnv>;
  fetchRows: typeof fetchRows;
  fetchFacet: typeof fetchFacet;
  /** Tables outside TABLES that need their own access check (e.g. sfgFor): a definition, or null to answer "Unknown table". */
  extra?: (table: string) => Promise<TableDef | null>;
  /** The reader's role: "" when signed in without one, null when not signed in. Needed for tables with `roles`. */
  role?: () => Promise<string | null>;
};

/** May this reader see the table? A restricted table reads as unknown to anyone else, so its name leaks nothing either. */
export async function mayRead(def: TableDef, role?: () => Promise<string | null>): Promise<boolean> {
  if (!def.roles) return true;
  const r = role ? await role() : null;
  return r !== null && (def.roles.length === 0 || def.roles.includes(r));
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function guarded(table: string, deps: TableDeps, run: (def: TableDef) => Promise<unknown>): Promise<Response> {
  try {
    const def = isTableName(table) ? TABLES[table] : ((await deps.extra?.(table)) ?? null);
    if (!def || !(await mayRead(def, deps.role))) return json({ error: "Unknown table" }, 404);
    return json(await run(def));
  } catch (e) {
    if (e instanceof ZodError) return json({ error: "Bad request" }, 400);
    // The cause stays in the server log; the browser gets a message it can show.
    console.error(`[tables] ${table}`, e);
    return json({ error: "Could not load" }, 500);
  }
}

/** One page of a table. */
export function handleRows(table: string, sp: URLSearchParams, deps: TableDeps): Promise<Response> {
  return guarded(table, deps, async (def) => {
    const params = parseTableParams(def, sp);
    return deps.fetchRows(def, params, await deps.env());
  });
}

/** The choices for one column's filter dropdown. */
export function handleFacets(table: string, sp: URLSearchParams, deps: TableDeps): Promise<Response> {
  return guarded(table, deps, async (def) => {
    const params = parseTableParams(def, sp);
    const filterable = def.columns.filter((c) => FILTER_KINDS.includes(c.kind)).map((c) => c.key);
    const { column, oq, offset } = z
      .object({
        column: z.string().refine((c) => filterable.includes(c)),
        oq: requestText.transform((s) => s.trim()).default(""),
        offset: z.coerce.number().int().min(0).max(100_000).default(0),
      })
      .parse(Object.fromEntries(["column", "oq", "offset"].flatMap((k) => (sp.has(k) ? [[k, sp.get(k)]] : []))));
    return deps.fetchFacet(def, column, params, oq, offset, await deps.env());
  });
}
