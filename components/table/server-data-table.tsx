"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, Copy, Download, Eye } from "lucide-react";
import { DateInput } from "@/components/ui/calendar";
import { Fragment, useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { ClientColumn } from "@/lib/tables/defs";
import type { TableParams } from "@/lib/tables/params";
import { clampPage, createLatest, createSync, tableUrl, getJson } from "@/lib/tables/client";
import { BLANK, FACET_PAGE, isWebLink, PAGE_SIZES, type FacetOption, type Row } from "@/lib/tables/shared";
import { int, km, shortDay, time } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Stat, Stats } from "@/components/ui/stat";
import { DataTable } from "./data-table";
import { FormulaButton } from "./formula";
import { Button, cn, Dash, EditPencil, FIELD, IconButton, Spinner } from "./ui";
import type { ColumnFilterType, DataTableColumn, FilterOptions, FilterState } from "./types";

type Page = { rows: Row[]; total: number; stats?: { label: string; value: number; note?: string; info?: string; filter?: { key: string; values: readonly string[] } }[] };
type State = Omit<TableParams, "machine">;
type Facet = { options: FacetOption[]; hasMore: boolean; loading: boolean; failed: boolean; oq: string };

/**
 * Given only to readers allowed to edit: columns with `edit` values get a dropdown and `editText` columns a text box
 * (`"multiline"`: a text area), each opened by its pencil;
 * `key` names the row's id column. `options`: a column's choices when they are not fixed (names from a table).
 * `locked`: this row's cell is not editable. `refresh`: columns whose save changes more than the cell, so the list reloads.
 */
export type EditSpec = {
  key: string;
  save: (id: string, column: string, value: string) => Promise<string | null>;
  options?: Record<string, readonly string[]>;
  locked?: (row: Row, column: string) => boolean;
  refresh?: readonly string[];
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

/** A Drive file's direct download link; any other link downloads as it is. */
const driveDownload = (url: string) => {
  const id = /drive\.google\.com/.test(url) && (url.match(/[?&]id=([\w-]+)/) ?? url.match(/\/file\/d\/([\w-]+)/))?.[1];
  return id ? `https://drive.google.com/uc?export=download&id=${id}` : url;
};

/** A file's View (new tab) and Download links; a missing link is left out. Clicks never open the row. */
function FileLinks({ view, down, label }: { view?: string; down?: string; label: string }) {
  const cls = "press inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-accent-ink hover:underline";
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      {view && (
        <a href={view} target="_blank" rel="noopener noreferrer" onClick={stop} className={cls} aria-label={`View ${label} (new tab)`}>
          <Eye className="size-3.5" aria-hidden />
          View
        </a>
      )}
      {down && (
        <a href={down} download target="_blank" rel="noopener noreferrer" onClick={stop} className={cls} aria-label={`Download ${label}`}>
          <Download className="size-3.5" aria-hidden />
          Download
        </a>
      )}
    </span>
  );
}

/** A column's own cell, with its link or badge when the column has `href`, `link` or `tones`. */
function LinkedCell({ column, row, plant }: { column: ClientColumn; row: Row; plant: string }) {
  const value = row[column.key];
  const cell = <Cell column={column} value={value} />;
  if (value === null || value === undefined || value === "") return cell;
  // Phone numbers stand out as badges (user, 15-Dec-26); a tap dials. Several numbers in one cell: split on , ; / or a new line.
  // A line "Name: number, number" is one person: one badge, each number dials by itself (user, 17-Dec-26).
  if (column.format === "phone" && typeof value === "string") {
    // With a markKey only that line is tinted, the others follow as alternative numbers (user, 23-Dec-26).
    const marked = column.markKey ? row[column.markKey] : undefined;
    const tone = (line: string) => (!column.markKey || line === marked ? "accent" : "neutral");
    const lines = value.split("\n");
    const firstOther = column.markKey ? lines.findIndex((l) => l !== marked) : -1;
    const numbers = (s: string) => s.split(/[,;/]+/).map((n) => n.trim()).filter(Boolean);
    const dial = (n: string) => (
      <a href={`tel:${n.replace(/[^\d+]/g, "")}`} className="whitespace-nowrap hover:underline">
        {n}
      </a>
    );
    return (
      <span className="inline-flex flex-wrap gap-1">
        {lines.map((line, l) => {
          const at = line.indexOf(":");
          const entry = at < 0 ? numbers(line).map((n) => <Badge key={n} tone={tone(line)}>{dial(n)}</Badge>) : (
            <Badge tone={tone(line)} wrap>
              {line.slice(0, at)}:{" "}
              {numbers(line.slice(at + 1)).map((n, i) => (
                <Fragment key={n}>
                  {i > 0 && ", "}
                  {dial(n)}
                </Fragment>
              ))}
            </Badge>
          );
          return (
            <Fragment key={line}>
              {l === firstOther && <span className="w-full text-xs text-ink-3">Alternative numbers</span>}
              {entry}
            </Fragment>
          );
        })}
      </span>
    );
  }
  if (column.format === "files" && typeof value === "string")
    return (
      <span className="flex flex-col gap-1">
        {value.split("\n").map((line, i) => {
          const [name, view, down] = line.split("\t");
          return (
            <span key={i} className="flex items-center gap-2">
              <span className="min-w-0 truncate" title={name}>
                {name}
              </span>
              <FileLinks view={view} down={down} label={name} />
            </span>
          );
        })}
      </span>
    );
  // laser-tender app/reports/page.tsx:95-99: a cell that is only a web link opens in a new tab.
  // also the app's own file links ("/api/costing-run/12/xlsx")
  if (column.link && (isWebLink(value) || /^\/[\w-]/.test(String(value ?? "")))) {
    const url = String(value).trim();
    return <FileLinks view={url} down={driveDownload(url)} label={column.label} />;
  }
  if (column.tones) return <Badge tone={column.tones[String(value)] ?? "neutral"} wrap>{cell}</Badge>;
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
    <span className={cn("wrap-break-word", !column.wrap && "line-clamp-3", column.editText === "multiline" && "whitespace-pre-wrap")} title={value}>
      {value}
    </span>
  );
}

/** A child row (a line under an opened row, `__child`): its value as plain text, never an edit box or a copy button; a custom cell
 *  of the page still gets it (it can tell by `__child`). */
function childAware(column: ClientColumn, custom: ((r: Row) => ReactNode) | undefined, cell: (r: Row) => ReactNode): (r: Row) => ReactNode {
  return function ChildAwareCell(r) {
    if (!r.__child) return cell(r);
    if (custom) return custom(r);
    return <Cell column={column} value={r[column.key]} />;
  };
}

/** A column with `note`: the cell, then that other column's value small under it (also under an edit box). */
function withNote(column: ClientColumn, cell: (r: Row) => ReactNode): (r: Row) => ReactNode {
  if (!column.note) return cell;
  const key = column.note;
  return function NoteCell(r) {
    const n = r[key];
    if (n === null || n === undefined || n === "") return cell(r);
    return (
      <span className="grid gap-0.5">
        {cell(r)}
        <span className="text-xs text-ink-3">{String(n)}</span>
      </span>
    );
  };
}

/** A column with `copy`: the cell, then a copy button. The click stays on the button: it never opens the row or a link around it. */
function withCopy(column: ClientColumn, cell: (r: Row) => ReactNode): (r: Row) => ReactNode {
  if (!column.copy) return cell;
  return function CopyCell(r) {
    const v = r[column.key];
    if (v === null || v === undefined || v === "") return cell(r);
    return (
      <span className="inline-flex items-start gap-1">
        <span className="min-w-0">{cell(r)}</span>
        <CopyButton text={String(v)} label={column.label} />
      </span>
    );
  };
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label} ${text}`}
      title={done ? "Copied" : `Copy ${text}`}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        void navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)), () => {});
      }}
      className="press inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-accent"
    >
      {done ? <Check className="size-3.5 text-good" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </button>
  );
}

const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));

/**
 * An editable cell: its value with a pencil; only the pencil opens the editor (user, 15-Dec-26). A dropdown (`options`) saves on
 * change; a text box saves on Enter or leaving it; a text area (`editText: "multiline"`) takes Enter as a new line and saves on
 * Ctrl/Cmd+Enter or leaving it. Escape gives up. On failure the stored value comes back and it says why.
 */
function EditCell({ column, row, plant, options, save }: { column: ClientColumn; row: Row; plant: string; options?: readonly string[]; save: (value: string) => Promise<string | null> }) {
  const editKey = column.editKey ?? column.key;
  const [value, setValue] = useState(row[editKey]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stored = str(value);
  const commit = async (next: string) => {
    setOpen(false);
    if (next === stored) return;
    const before = value;
    setValue(column.kind === "bool" ? next === "true" : next);
    setBusy(true);
    const why = await save(next).catch(() => "Could not save. Try again.");
    setBusy(false);
    setError(why);
    if (why) setValue(before);
  };
  const keys = (multi: boolean) => (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (!multi || e.ctrlKey || e.metaKey)) e.currentTarget.blur();
    if (e.key === "Escape") {
      e.currentTarget.value = stored;
      e.currentTarget.blur();
    }
  };
  const text = { "aria-label": column.label, autoFocus: true, defaultValue: stored, onBlur: (e: { currentTarget: { value: string } }) => commit(e.currentTarget.value.trim()) };
  if (open)
    return options ? (
      <select
        aria-label={column.label}
        autoFocus
        className={cn(FIELD, "h-7 min-w-32 px-1.5 text-xs")}
        value={stored}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      >
        {stored === "" && <option value="">–</option>}
        {stored !== "" && !options.includes(stored) && <option value={stored}>{stored}</option>}
        {options.map((v) => (
          <option key={v} value={v}>
            {column.kind === "bool" ? yesNo(column, v === "true") : v}
          </option>
        ))}
      </select>
    ) : column.editText === "multiline" ? (
      <textarea {...text} rows={3} title="Enter: new line · Ctrl+Enter or click away: save · Esc: cancel" className={cn(FIELD, "min-w-40 resize-y px-1.5 py-1 text-xs")} onKeyDown={keys(true)} />
    ) : column.kind === "day" ? (
      // A date opens the app's calendar (user, 21-Dec-26): a pick saves at once, Clear empties it, Escape or a click away gives up.
      <DateInput label={column.label} value={stored} autoOpen onChange={(v) => void commit(v)} onClose={() => setOpen(false)} className="min-w-36" />
    ) : (
      <input {...text} className={cn(FIELD, "h-7 min-w-24 px-1.5 text-xs")} onKeyDown={keys(false)} />
    );
  return (
    <span className="inline-flex items-start gap-1">
      <span className="min-w-0">
        <LinkedCell column={column} row={{ ...row, [editKey]: value }} plant={plant} />
      </span>
      {column.kind === "day" ? (
        // a date's edit button is the calendar (user, 21-Dec-26)
        <IconButton label={`Pick ${column.label}`} size="sm" disabled={busy} onClick={(e) => (e.stopPropagation(), setOpen(true))}>
          <CalendarDays className="size-3.5" aria-hidden />
        </IconButton>
      ) : (
        <EditPencil label={column.label} disabled={busy} onClick={() => setOpen(true)} />
      )}
      {busy && <Spinner className="mt-1 size-3" />}
      {error && (
        <span role="alert" className="text-xs text-bad" title={error}>
          Not saved
        </span>
      )}
    </span>
  );
}

/** The view a table opens on (from the page's URL), already checked by the server. */
export type StartView = Partial<Pick<TableParams, "sort" | "dir" | "filters" | "text" | "range">>;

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
  /** A row click tells the page: a window CustomEvent of this name with the row as `detail` (e.g. select it on a drawing). */
  rowEvent?: string;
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
  rowEvent,
  edit,
  cells,
  rowActions,
  range: outsideRange,
  expand,
  belowStats,
}: ServerDataTableProps & {
  /** Collapsible detail under each row (a page's own "use client" wrapper; functions cannot come from the server). */
  expand?: { render?: (row: Row) => ReactNode; label?: string; children?: (row: Row) => Promise<Row[]> };
  /** Shown between the table's figures and the table, e.g. the page's buttons for the rows; never a filter a column has (user, 26-Dec-26). */
  belowStats?: ReactNode;
  edit?: EditSpec;
  /** Column key -> its cell, replacing the default one. */
  cells?: Record<string, (row: Row) => ReactNode>;
  /** A last column with the row's buttons or forms. */
  /** `first`: the actions stand as the first column, pinned, so a tick box or button is seen without scrolling (user, 23-Dec-26). */
  rowActions?: { header: string; width?: number; first?: boolean; cell: (row: Row) => ReactNode };
  /** A page's own range filter outside the table (e.g. a date From / To above it): column key -> bounds; a change asks the
   *  server for the rows only, not the whole page again (user, 23-Dec-26). */
  range?: Record<string, { ge?: string; le?: string }>;
}) {
  const router = useRouter();
  const fresh: State = { key: scopeKey, page: 1, size: defaultSize, sort: null, dir: "desc", filters: {}, text: {}, range: {}, ...start };
  const freshKey = JSON.stringify(fresh);
  const [state, setState] = useState(fresh);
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
      setShown({ key: `${JSON.stringify({ machine, ...fresh })}|${version}|${retries}`, data: initial, failed: false });
    } else if (JSON.stringify(state) === freshKey) {
      // The server just sent a fresh page 1 for the starting view: show it, no request needed.
      setShown({ key, data: initial, failed: false });
    }
  }
  // The page's own range filter changed: take it into the table's state (during render, like `seen` above).
  const [seenRange, setSeenRange] = useState(JSON.stringify(outsideRange ?? null));
  if (outsideRange && JSON.stringify(outsideRange) !== seenRange) {
    setSeenRange(JSON.stringify(outsideRange));
    setState((s) => {
      const next = { ...s.range };
      for (const [k, b] of Object.entries(outsideRange)) {
        if (b.ge || b.le) next[k] = { ...(b.ge && { ge: b.ge }), ...(b.le && { le: b.le }) };
        else delete next[k];
      }
      return { ...s, page: 1, range: next };
    });
  }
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
  useEffect(() => () => sync.cancel(), [sync]);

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
      ...(rowActions?.first ? [{ id: "__actions", header: rowActions.header, width: rowActions.width ?? 140, sortable: false, frozen: true, cell: rowActions.cell }] : []),
      ...columns.filter((c) => !c.hidden).map((c, i): DataTableColumn<Row> => ({
        id: c.key,
        header: c.label,
        // an editable date needs room for the date field and its calendar button
        width: c.width ?? (c.wrap ? 360 : Math.max(c.kind === "day" && c.editText && edit ? 180 : WIDTH[c.kind], Math.min(260, 24 + c.label.length * 8))),
        wrap: c.wrap,
        group: c.frozen ? undefined : c.group, // a pinned column stands alone: the rest of its group scrolls
        ranges: c.ranges,
        rangeOf: c.rangeOf ? { id: c.rangeOf, label: columns.find((x) => x.key === c.rangeOf)?.label ?? c.rangeOf } : undefined,
        align: c.kind === "number" ? "right" : undefined,
        frozen: i === 0 || !!c.frozen,
        search: c.kind === "text",
        filter:
          c.kind === "text" ? { type: "select" } : c.kind === "bool" ? { type: "boolean", words: c.words } : c.kind === "day" ? { type: "dateRange" } : c.kind === "number" ? { type: "numberRange" } : undefined,
        optionLabel: (v) => optionLabel(c, v),
        cell: childAware(c, cells?.[c.key], withNote(c, withCopy(c,
          cells?.[c.key] ??
          ((r) => {
            const options = edit?.options?.[c.key] ?? c.edit;
            if (!edit || !(options || c.editText) || edit.locked?.(r, c.key)) return <LinkedCell column={c} row={r} plant={linkPlant} />;
            const save = async (v: string) => {
              const why = await edit.save(String(r[edit.key]), c.key, v);
              if (!why && edit.refresh?.includes(c.key)) setRetries((n) => n + 1);
              return why;
            };
            // Keyed by row id and value, so a new page or a reload shows the stored value.
            const key = `${String(r[edit.key])}:${String(r[c.key])}:${String(r[c.editKey ?? c.key])}`;
            return <EditCell key={key} column={c} row={r} plant={linkPlant} options={options} save={save} />;
          })))),
      })),
      ...(rowActions && !rowActions.first ? [{ id: "__actions", header: rowActions.header, width: rowActions.width ?? 140, sortable: false, cell: rowActions.cell }] : []),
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
        <div className="mb-3">
          <Stats role="status">
            {stats.map((s) => {
              // A figure with a filter is a button (Puja, 15-Dec-26): it filters the table, and the other figures follow (cascade).
              const f = s.filter;
              const shown = { label: s.label, value: s.value.toLocaleString("en-IN"), note: s.note && s.info ? <>{s.note}. {s.info}</> : (s.info ?? s.note) };
              if (!f) return <Stat key={s.label} {...shown} />;
              const keys = [...new Set(stats.flatMap((x) => (x.filter ? [x.filter.key] : [])))];
              const on = f.values.length > 0 && (state.filters[f.key] ?? []).join("\u0000") === [...f.values].join("\u0000");
              const pick = () => setState((st) => {
                const filters = { ...st.filters };
                if (!f.values.length || on) for (const k of (f.values.length ? [f.key] : keys)) delete filters[k];
                else filters[f.key] = [...f.values];
                return { ...st, page: 1, filters };
              });
              return <Stat key={s.label} {...shown} on={on} onPick={pick} />;
            })}
          </Stats>
        </div>
      )}
      {belowStats && <div className="mb-3 grid gap-2">{belowStats}</div>}
      <DataTable<Row>
        caption={title}
        expand={expand}
        onRowClick={
          rowLink
            ? (r) => r[rowLink.key] != null && r[rowLink.key] !== "" && router.push(`${rowLink.path}/${encodeURIComponent(String(r[rowLink.key]))}`)
            : rowEvent
              ? (r) => window.dispatchEvent(new CustomEvent(rowEvent, { detail: r }))
              : undefined
        }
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
        onResetFilters={() => change({ filters: {}, text: {}, range: {} })}
        getFilterOptions={(id): FilterOptions => {
          const f = facets[id];
          const c = byKey.get(id)!;
          return { options: f ? f.options.map((o) => ({ value: o.value, count: o.count, label: optionLabel(c, o.value) })) : null, loading: f?.loading ?? false, failed: f?.failed, hasMore: f?.hasMore };
        }}
        onFilterOpen={(id) => loadFacet(id, "", 0)}
        onFilterSearch={(id, oq) => loadFacet(id, oq, 0)}
        onFilterMore={(id) => loadFacet(id, facets[id]?.oq ?? "", facets[id]?.options.filter((o) => o.value !== BLANK).length ?? FACET_PAGE)}
        columnVisibility={hidden}
        onColumnVisibilityChange={setHidden}
        loading={loading && !shown.failed}
        error={shown.failed ? "The database may be waking up." : null}
        onRetry={() => setRetries((n) => n + 1)}
        actions={
          // Every row under this search, filters and sort, not just this page (laser-tender components/FilterTable.tsx:90).
          <>
            <FormulaButton columns={columns} view={state} onApply={change} />
            <Button size="sm" icon={<Download className="size-3.5" aria-hidden />} disabled={!total} onClick={() => window.location.assign(tableUrl(table, params).replace("?", "/export?"))}>
              Export to Excel
            </Button>
          </>
        }
      />
    </>
  );
}
