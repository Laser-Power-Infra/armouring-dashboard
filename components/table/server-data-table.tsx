"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ClientColumn } from "@/lib/tables/defs";
import type { TableParams } from "@/lib/tables/params";
import { clampPage, createLatest, createSync, debounce, tableUrl } from "@/lib/tables/client";
import { BLANK, FACET_PAGE, PAGE_SIZES, type FacetOption, type Row, type Tone } from "@/lib/tables/shared";
import { int, km, shortDay, time } from "@/lib/format";
import { Stat } from "@/components/ui/panel";
import { DataTable } from "./data-table";
import { Button, cn, Dash, FIELD, Spinner } from "./ui";
import type { ColumnFilterType, DataTableColumn, FilterOptions, FilterState } from "./types";

type Page = { rows: Row[]; total: number; stats?: { label: string; value: number }[] };
type State = Omit<TableParams, "machine">;
type Facet = { options: FacetOption[]; hasMore: boolean; loading: boolean; failed: boolean; oq: string };

/** Given only to readers allowed to edit: columns with `edit` values become dropdowns; `key` names the row's id column. */
export type EditSpec = { key: string; save: (id: string, column: string, value: string) => Promise<string | null> };

const getJson = async <T,>(url: string, signal: AbortSignal): Promise<T> => {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
};

const WIDTH: Record<ClientColumn["kind"], number> = { text: 180, bool: 130, day: 130, number: 130, time: 110 };
const yesNo = (c: ClientColumn, v: boolean) => (v ? c.words?.[0] || "Yes" : c.words?.[1] || "No");

/** How a filter value reads: blank, yes/no words, a day. */
function optionLabel(c: ClientColumn, value: string) {
  if (value === BLANK) return "(blank)";
  if (c.kind === "bool") return yesNo(c, value === "true");
  if (c.kind === "day") return shortDay(value);
  return value;
}

const TONES: Record<Tone, string> = {
  critical: "bg-bad-soft text-bad",
  warning: "bg-warn-soft text-warn",
  good: "bg-good-soft text-good",
  accent: "bg-accent-soft text-accent-ink",
  neutral: "bg-hover text-ink-2",
};

/** A status word on its tone. Exported for custom cells. */
export function ToneBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

/** A column's own cell, with its link or badge when the column has `href` or `tones`. */
function LinkedCell({ column, row, plant }: { column: ClientColumn; row: Row; plant: string }) {
  const value = row[column.key];
  const cell = <Cell column={column} value={value} />;
  if (value === null || value === undefined || value === "") return cell;
  if (column.tones) return <ToneBadge tone={column.tones[String(value)] ?? "neutral"}>{cell}</ToneBadge>;
  const target = column.hrefKey ? row[column.hrefKey] : value;
  if (column.href && target !== null && target !== undefined && target !== "")
    return (
      <Link href={`${column.href.startsWith("/") ? `/${plant}` : "/"}${column.href}/${encodeURIComponent(String(target))}`} className="font-medium text-accent-ink hover:underline">
        {cell}
      </Link>
    );
  return cell;
}

function Cell({ column, value }: { column: ClientColumn; value: Row[string] | undefined }) {
  if (value === null || value === undefined || value === "") return <Dash />;
  if (typeof value === "boolean") {
    const word = value ? column.words?.[0] || "Yes" : column.words?.[1];
    return word === "" ? <Dash /> : <span className="text-ink-2">{word ?? "No"}</span>;
  }
  if (typeof value === "number") {
    if (column.format === "km") return km(value, 2);
    if (column.format === "bal") return value < 0.05 ? <Dash /> : km(value, 2);
    if (column.format === "plain") return value.toLocaleString("en-IN", { maximumFractionDigits: 6 });
    // Bobbins still to wind: nothing left reads "Done", more wound than needed reads "3 extra".
    if (column.format === "toWind" && value <= 0) return <span className="text-ink-2">{value < 0 ? `${int(-value)} extra` : "Done"}</span>;
    return int(Math.round(value));
  }
  if (column.kind === "time") return time(new Date(value));
  if (column.kind === "day") return shortDay(value);
  return (
    <span className="line-clamp-3 wrap-break-word" title={value}>
      {value}
    </span>
  );
}

/** A dropdown that saves on change; on failure it goes back to the stored value and says why. */
function EditCell({ column, value, save }: { column: ClientColumn; value: Row[string]; save: (value: string) => Promise<string | null> }) {
  const [current, setCurrent] = useState(value === null ? "" : String(value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <select
        aria-label={column.label}
        className={cn(FIELD, "h-7 min-w-32 px-1.5 text-xs")}
        value={current}
        disabled={busy}
        onChange={async (e) => {
          const next = e.target.value;
          const before = current;
          setCurrent(next);
          setBusy(true);
          const why = await save(next).catch(() => "Could not save. Try again.");
          setBusy(false);
          setError(why);
          if (why) setCurrent(before);
        }}
      >
        {current === "" && <option value="">–</option>}
        {column.edit!.map((v) => (
          <option key={v} value={v}>
            {column.kind === "bool" ? yesNo(column, v === "true") : v}
          </option>
        ))}
      </select>
      {busy && <Spinner className="size-3" />}
      {error && (
        <span role="alert" className="text-xs text-bad" title={error}>
          Not saved
        </span>
      )}
    </span>
  );
}

/** The view a table opens on (from the page's URL), already checked by the server. */
export type StartView = Partial<Pick<TableParams, "q" | "sort" | "dir" | "filters" | "text" | "range">>;

/** Everything a ServerDataTable needs from the server; made by tableProps() in ./server-table. */
export type ServerDataTableProps = {
  table: string;
  machine: string;
  title: string;
  columns: ClientColumn[];
  initial: Page;
  defaultSort: { key: string; dir: "asc" | "desc" } | null;
  defaultSize: number;
  version: string;
  /** The table's scope key (one order / item / lot); sent as `key` on every request. */
  scopeKey?: string;
  /** The view the table opens on and goes back to when the server sends a new one. */
  start?: StartView;
  /** Plant for `href` links; defaults to `machine` lower-cased. */
  plant?: string;
  /** A row click opens `${path}/<the row's `key` value>` (e.g. an enquiry's docket page). */
  rowLink?: { path: string; key: string };
};

/**
 * A /api/tables table: paging, sort, search, filters and filter values all come from the server; the browser
 * holds one page. `initial` is page 1 as rendered on the server, so there is no loading flash on arrival.
 * `version` changes each time the server renders the block again: the table then takes the new page 1, or,
 * if the reader has moved away from the default view, asks again for the view they are on.
 * `cells` and `rowActions` are for a page's own "use client" wrapper (functions cannot come from the server).
 */
export function ServerDataTable({
  table,
  machine,
  title,
  columns,
  initial,
  defaultSort,
  defaultSize,
  version,
  scopeKey = "",
  start,
  plant,
  rowLink,
  edit,
  cells,
  rowActions,
}: ServerDataTableProps & {
  edit?: EditSpec;
  /** Column key -> its cell, replacing the default one. */
  cells?: Record<string, (row: Row) => ReactNode>;
  /** A last column with the row's buttons or forms. */
  rowActions?: { header: string; width?: number; cell: (row: Row) => ReactNode };
}) {
  const router = useRouter();
  const fresh: State = { key: scopeKey, page: 1, size: defaultSize, sort: null, dir: "desc", q: "", filters: {}, text: {}, range: {}, ...start };
  const freshKey = JSON.stringify(fresh);
  const [state, setState] = useState(fresh);
  const [typed, setTyped] = useState(fresh.q);
  const [retries, setRetries] = useState(0);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const params: TableParams = { machine, ...state };
  const key = `${JSON.stringify(params)}|${version}|${retries}`;
  // What is on screen, and which request it answers. Loading = the wanted request is not the shown one.
  const [shown, setShown] = useState({ key, data: initial, failed: false });
  const [sync] = useState(() => createSync<Page>());
  const [seen, setSeen] = useState({ version, freshKey });
  if (seen.version !== version || seen.freshKey !== freshKey) {
    setSeen({ version, freshKey });
    if (seen.freshKey !== freshKey) {
      // The page opened another view (a new ?status=, another order): start there, with the page 1 the server sent.
      setState(fresh);
      setTyped(fresh.q);
      setShown({ key: `${JSON.stringify({ machine, ...fresh })}|${version}|${retries}`, data: initial, failed: false });
    } else if (JSON.stringify(state) === freshKey) {
      // The server just sent a fresh page 1 for the starting view: show it, no request needed.
      setShown({ key, data: initial, failed: false });
    }
  }
  const [search] = useState(() => debounce((q: string) => setState((s) => (s.q === q ? s : { ...s, q, page: 1 }))));
  const loading = shown.key !== key;

  useEffect(() => {
    sync
      .want(key, shown.key, (signal) => getJson<Page>(tableUrl(table, params), signal))
      .then((data) => {
        if (!data) return; // already on screen, or a newer request took over
        const last = clampPage(params.page, params.size, data.total);
        // The list shrank under us: step back to its last page instead of showing nothing.
        if (last !== params.page) setState((s) => ({ ...s, page: last }));
        else setShown({ key, data, failed: false });
      })
      .catch(() => setShown((s) => ({ ...s, key, failed: true })));
    // `key` stands for params, version and retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => (search.cancel(), sync.cancel()), [search, sync]);

  /** Any change to what is shown starts again from page 1. */
  const change = (patch: Partial<State>) => setState((s) => ({ ...s, page: 1, ...patch }));

  // Filter values with counts, for the one panel open at a time.
  const [facets, setFacets] = useState<Record<string, Facet>>({});
  const [latest] = useState(() => createLatest<{ options: FacetOption[]; hasMore: boolean }>());
  useEffect(() => () => latest.cancel(), [latest]);
  const loadFacet = (column: string, oq: string, offset: number) => {
    setFacets((f) => ({ ...f, [column]: { options: offset ? (f[column]?.options ?? []) : [], hasMore: false, loading: true, failed: false, oq } }));
    latest
      .run((signal) => getJson(tableUrl(table, params, { column, oq, offset }), signal))
      .then((res) => res && setFacets((f) => ({ ...f, [column]: { options: offset ? [...(f[column]?.options ?? []), ...res.options] : res.options, hasMore: res.hasMore, loading: false, failed: false, oq } })))
      .catch(() => setFacets((f) => ({ ...f, [column]: { ...f[column], loading: false, failed: true } })));
  };

  const byKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);
  const linkPlant = plant ?? machine.toLowerCase();
  const tableColumns = useMemo(
    (): DataTableColumn<Row>[] => [
      ...columns.filter((c) => !c.hidden).map((c, i): DataTableColumn<Row> => ({
        id: c.key,
        header: c.label,
        width: Math.max(WIDTH[c.kind], Math.min(260, 24 + c.label.length * 8)),
        align: c.kind === "number" ? "right" : undefined,
        frozen: i === 0,
        search: c.kind === "text",
        filter:
          c.kind === "text" ? { type: "select" } : c.kind === "bool" ? { type: "boolean", words: c.words } : c.kind === "day" ? { type: "dateRange" } : c.kind === "number" ? { type: "numberRange" } : undefined,
        optionLabel: (v) => optionLabel(c, v),
        cell:
          cells?.[c.key] ??
          ((r) =>
            edit && c.edit ? (
              // Keyed by row id and value, so a new page or a reload shows the stored value.
              <EditCell key={`${String(r[edit.key])}:${String(r[c.key])}`} column={c} value={r[c.key]} save={(v) => edit.save(String(r[edit.key]), c.key, v)} />
            ) : (
              <LinkedCell column={c} row={r} plant={linkPlant} />
            )),
      })),
      ...(rowActions ? [{ id: "__actions", header: rowActions.header, width: rowActions.width ?? 140, sortable: false, cell: rowActions.cell }] : []),
    ],
    [columns, edit, cells, rowActions, linkPlant],
  );

  // The table's filter state, read from the request params.
  const filters: Record<string, FilterState> = {};
  for (const c of columns) {
    const f: FilterState = {};
    const values = state.filters[c.key];
    if (values?.length) {
      if (c.kind === "bool") f.boolean = values[0] === "true";
      else f.select = values;
    }
    if (state.text[c.key]) f.text = state.text[c.key];
    if (state.range[c.key]) f.range = state.range[c.key];
    if (Object.keys(f).length) filters[c.key] = f;
  }

  const onFilterChange = (id: string, type: ColumnFilterType, value: unknown) =>
    setState((s) => {
      const next = { ...s, page: 1, filters: { ...s.filters }, text: { ...s.text }, range: { ...s.range } };
      if (type === "select") next.filters[id] = (value as string[] | undefined) ?? [];
      else if (type === "boolean") next.filters[id] = value === undefined ? [] : [String(value)];
      else if (type === "text") next.text[id] = (value as string | undefined) ?? "";
      else if (type === "range") next.range[id] = (value as FilterState["range"]) ?? {};
      // Empty entries are dropped so the request and the "untouched" check stay clean.
      for (const k of Object.keys(next.filters)) if (!next.filters[k].length) delete next.filters[k];
      for (const k of Object.keys(next.text)) if (!next.text[k]) delete next.text[k];
      for (const k of Object.keys(next.range)) if (!next.range[k].ge && !next.range[k].le) delete next.range[k];
      return next;
    });

  const sortKey = state.sort ?? defaultSort?.key;
  const { rows, total, stats } = shown.data;

  return (
    <>
      {stats && (
        // The table's own figures over the rows that match (e.g. Sales contract: laser-tender app/sales-contract/page.tsx:366-371).
        <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4" role="status">
          {stats.map((s) => (
            <div key={s.label} className="rounded-panel border border-line-2 bg-surface p-3">
              <Stat label={s.label} value={s.value.toLocaleString("en-IN")} />
            </div>
          ))}
        </div>
      )}
      <DataTable<Row>
        caption={title}
        onRowClick={rowLink && ((r) => r[rowLink.key] != null && r[rowLink.key] !== "" && router.push(`${rowLink.path}/${encodeURIComponent(String(r[rowLink.key]))}`))}
        columns={tableColumns}
        rows={rows}
        getRowId={(r, i) => (edit ? String(r[edit.key]) : String(i))}
        total={total}
        page={state.page}
        pageSize={state.size}
        pageSizeOptions={PAGE_SIZES}
        onPageChange={(page) => setState((s) => ({ ...s, page }))}
        onPageSizeChange={(size) => change({ size })}
        sort={sortKey ? { column: sortKey, direction: (state.sort ? state.dir : defaultSort?.dir) ?? "desc" } : null}
        onSortChange={(s) => byKey.has(s.column) && change({ sort: s.column, dir: s.direction })}
        filters={filters}
        onFilterChange={onFilterChange}
        onResetFilters={() => {
          search.cancel();
          setTyped("");
          change({ q: "", filters: {}, text: {}, range: {} });
        }}
        getFilterOptions={(id): FilterOptions => {
          const f = facets[id];
          const c = byKey.get(id)!;
          return { options: f ? f.options.map((o) => ({ value: o.value, count: o.count, label: optionLabel(c, o.value) })) : null, loading: f?.loading ?? false, failed: f?.failed, hasMore: f?.hasMore };
        }}
        onFilterOpen={(id) => loadFacet(id, "", 0)}
        onFilterSearch={(id, oq) => loadFacet(id, oq, 0)}
        onFilterMore={(id) => loadFacet(id, facets[id]?.oq ?? "", facets[id]?.options.filter((o) => o.value !== BLANK).length ?? FACET_PAGE)}
        search={{
          label: `Search ${title.toLowerCase()}`,
          value: typed,
          pending: typed.trim() !== state.q,
          onChange: (v) => {
            setTyped(v);
            search.call(v.trim());
          },
          onSubmit: search.flush,
        }}
        columnVisibility={hidden}
        onColumnVisibilityChange={setHidden}
        loading={loading && !shown.failed}
        error={shown.failed ? "The database may be waking up." : null}
        onRetry={() => setRetries((n) => n + 1)}
        actions={
          // Every row under this search, filters and sort, not just this page (laser-tender components/FilterTable.tsx:90).
          <Button size="sm" icon={<Download className="size-3.5" aria-hidden />} disabled={!total} onClick={() => window.location.assign(tableUrl(table, params).replace("?", "/export?"))}>
            Export to Excel
          </Button>
        }
      />
    </>
  );
}
