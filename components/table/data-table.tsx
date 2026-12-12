"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3, ListFilter, Search, SearchX, X } from "lucide-react";
import { ColumnFilterPanel, summarizeFilter } from "./column-filter";
import { Button, CheckMark, Clamp, cn, Dash, EmptyState, FIELD, IconButton, Input, Popover, Spinner } from "./ui";
import { isFilterActive, type DataTableColumn, type DataTableProps } from "./types";

// Tender's v2 data table (components/v2/data-table/data-table.tsx), ported. Presentational: the page (or
// ServerDataTable) owns paging, sort and filters. Kept: sort, per-column filter panels, chips + reset, column
// picker, resizing, pinned columns, virtualised rows, pagination, loading/error/empty. Added: a search box.
// Dropped: filter formula, saved filters, the assistant hook, stacked columns and row groups.

const DEFAULT_WIDTH = 180;
const MIN_WIDTH = 50;
const MAX_FROZEN_SHARE = 0.5;

interface Placed<Row> {
  column: DataTableColumn<Row>;
  left: number | null;
  isLastFrozen: boolean;
}

const pinnedShadow = "group-data-[sx=true]/dt:shadow-[6px_0_8px_-6px_rgb(0_0_0/0.18)]";

/* --------------------------------- Header ---------------------------------- */

function HeaderCellInner<Row>({
  column,
  width,
  left,
  isLastFrozen,
  sortDirection,
  onSort,
  onPick,
  onResize,
  ...panel
}: {
  column: DataTableColumn<Row>;
  width: number;
  left: number | null;
  isLastFrozen: boolean;
  sortDirection: "asc" | "desc" | null;
  onSort: (columnId: string) => void;
  onPick: (columnId: string, direction: "asc" | "desc") => void;
  onResize: (columnId: string, width: number) => void;
} & Pick<DataTableProps<Row>, "onFilterChange" | "getFilterOptions" | "onFilterOpen" | "onFilterSearch" | "onFilterMore"> & {
    state: DataTableProps<Row>["filters"][string] | undefined;
  }) {
  const sortable = column.sortable !== false;
  const hasFilter = !!column.search || !!column.filter || sortable;
  const active = isFilterActive(panel.state);

  // Pointer capture keeps the drag alive when the cursor leaves the handle.
  const onHandleDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    let frame = 0;
    const move = (ev: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => onResize(column.id, Math.max(MIN_WIDTH, width + ev.clientX - startX)));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  return (
    <th
      scope="col"
      aria-sort={sortDirection === "asc" ? "ascending" : sortDirection === "desc" ? "descending" : undefined}
      style={left != null ? { left } : undefined}
      className={cn("glass sticky top-0 border-b p-0 text-left align-middle font-medium", left != null ? "z-(--z-header-pinned)" : "z-(--z-header)", isLastFrozen && pinnedShadow)}
    >
      <div className={cn("flex h-10 items-center gap-0.5 pl-3 pr-1.5", column.align === "right" && "flex-row-reverse pl-1.5 pr-3")}>
        <button
          type="button"
          disabled={!sortable}
          onClick={() => onSort(column.id)}
          className={cn("flex min-w-0 flex-1 items-center gap-1 text-xs text-ink-2 disabled:cursor-default", column.align === "right" ? "flex-row-reverse text-right" : "text-left")}
        >
          <span className="truncate" title={column.header}>
            {column.header}
          </span>
          {sortDirection === "asc" && <ArrowUp className="size-3 shrink-0 text-accent" aria-hidden />}
          {sortDirection === "desc" && <ArrowDown className="size-3 shrink-0 text-accent" aria-hidden />}
        </button>
        {hasFilter && (
          <Popover
            label={`Filter ${column.header}`}
            trigger={{
              content: <ListFilter className="size-3.5" />,
              className: cn("press not-disabled:hover:bg-hover relative inline-flex size-6 shrink-0 items-center justify-center rounded-md text-ink-2", active && "bg-accent-soft text-accent"),
            }}
          >
            <ColumnFilterPanel column={column} sortDirection={sortDirection} onSort={onPick} {...panel} />
          </Popover>
        )}
      </div>
      <span
        role="separator"
        aria-orientation="vertical"
        onPointerDown={onHandleDown}
        className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none after:absolute after:inset-y-2.5 after:right-1/2 after:w-px after:bg-line hover:after:inset-y-1 hover:after:w-0.5 hover:after:bg-accent"
      />
    </th>
  );
}

// Memoised: the table re-renders on every state change and on each step of a column drag.
const HeaderCell = memo(HeaderCellInner) as typeof HeaderCellInner;

/* ---------------------------------- Rows ----------------------------------- */

function RowInner<Row>({ row, placed, index, measure, onRowClick }: { row: Row; placed: Placed<Row>[]; index: number; measure: (el: Element | null) => void; onRowClick?: (row: Row) => void }) {
  return (
    <tr
      ref={measure}
      data-index={index}
      className={cn("group/row", onRowClick && "cursor-pointer")}
      // A click on the row opens it; links, buttons and fields inside keep their own click.
      onClick={onRowClick && ((e) => !(e.target as HTMLElement).closest("a,button,input,select,textarea,label") && onRowClick(row))}
    >
      {placed.map(({ column, left, isLastFrozen }) => (
        <td
          key={column.id}
          style={left != null ? { left } : undefined}
          className={cn(
            "h-px border-b bg-surface px-3 py-2 align-top group-hover/row:bg-(--row-hover-bg)",
            column.align === "right" && "text-right tabular-nums",
            left != null && "sticky z-(--z-pinned)",
            isLastFrozen && pinnedShadow,
          )}
        >
          {cellContent(column, row)}
        </td>
      ))}
      <td aria-hidden className="border-b bg-surface group-hover/row:bg-(--row-hover-bg)" />
    </tr>
  );
}

const RowView = memo(RowInner) as typeof RowInner;

function cellContent<Row>(column: DataTableColumn<Row>, row: Row) {
  // Custom cells (forms, lists, badges) keep the same 3-line row cap as text; more scrolls inside the cell.
  if (column.cell) return <Clamp>{column.cell(row)}</Clamp>;
  const text = column.text ? column.text(row) : String((row as Record<string, unknown>)[column.id] ?? "");
  return text ? <Clamp>{text}</Clamp> : <Dash />;
}

/** Owns the virtualizer, so a scroll re-renders the rows only. */
function BodyInner<Row>({ rows, getRowId, scrollRef, placed, loading, onRowClick }: { rows: Row[]; getRowId: DataTableProps<Row>["getRowId"]; scrollRef: RefObject<HTMLDivElement | null>; placed: Placed<Row>[]; loading: boolean; onRowClick?: (row: Row) => void }) {
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 41,
    overscan: 8,
    // The server render has no scroll box to measure: draw the first rows as if the box were 800 px tall.
    initialRect: { width: 1200, height: 800 },
    getItemKey: (i) => getRowId(rows[i], i),
  });
  const items = virtualizer.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? virtualizer.getTotalSize() - items[items.length - 1].end : 0;
  return (
    <tbody className={cn("transition-opacity duration-(--dur-pop)", loading && "opacity-60")}>
      {padTop > 0 && (
        <tr aria-hidden>
          <td colSpan={placed.length + 1} style={{ height: padTop }} />
        </tr>
      )}
      {items.map((item) => (
        <RowView key={item.key} row={rows[item.index]} index={item.index} placed={placed} measure={virtualizer.measureElement} onRowClick={onRowClick} />
      ))}
      {padBottom > 0 && (
        <tr aria-hidden>
          <td colSpan={placed.length + 1} style={{ height: padBottom }} />
        </tr>
      )}
    </tbody>
  );
}

const Body = memo(BodyInner) as typeof BodyInner;

/* ------------------------------- Pagination -------------------------------- */

function pageWindow(page: number, pageCount: number): number[] {
  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  const end = Math.min(pageCount, start + 4);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

const fmt = (n: number) => n.toLocaleString("en-IN");

function Pagination({ total, page, pageSize, pageSizeOptions, onPageChange, onPageSizeChange, noun, loading }: Pick<DataTableProps<unknown>, "total" | "page" | "pageSize" | "pageSizeOptions" | "onPageChange" | "onPageSizeChange"> & { noun: string; loading: boolean }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2 text-xs text-ink-2">
      <span className="flex items-center gap-2 tabular-nums" aria-live="polite">
        {fmt(from)}–{fmt(to)} of {fmt(total)} {noun}
        {loading && <Spinner className="size-3" />}
      </span>
      <label className="flex items-center gap-1.5 whitespace-nowrap">
        <span>Rows per page</span>
        <select className={cn(FIELD, "h-7 w-18 px-1.5 text-xs")} value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {pageSizeOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <nav aria-label="Pagination" className="ml-auto flex items-center gap-0.5">
        <IconButton size="sm" label="First page" disabled={page <= 1} onClick={() => onPageChange(1)}>
          <ChevronsLeft className="size-3.5" />
        </IconButton>
        <IconButton size="sm" label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="size-3.5" />
        </IconButton>
        {pageWindow(page, pageCount).map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? "page" : undefined}
            onClick={() => onPageChange(p)}
            className={cn("press h-6 min-w-6 rounded-md px-1.5 tabular-nums", p === page ? "bg-accent-soft font-medium text-accent-ink" : "not-disabled:hover:bg-hover")}
          >
            {p}
          </button>
        ))}
        <IconButton size="sm" label="Next page" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRight className="size-3.5" />
        </IconButton>
        <IconButton size="sm" label="Last page" disabled={page >= pageCount} onClick={() => onPageChange(pageCount)}>
          <ChevronsRight className="size-3.5" />
        </IconButton>
      </nav>
    </footer>
  );
}

/* ------------------------------- Toolbar bits ------------------------------- */

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-6 max-w-80 items-center gap-1 rounded-md bg-accent-soft pl-2 pr-1 text-xs text-accent-ink transition-[scale,opacity] duration-(--dur-pop) ease-out starting:scale-95 starting:opacity-0">
      <span className="truncate" title={label}>
        {label}
      </span>
      <button type="button" aria-label={`Remove filter: ${label}`} onClick={onRemove} className="press not-disabled:hover:bg-hover flex size-4 shrink-0 items-center justify-center rounded">
        <X className="size-3" />
      </button>
    </span>
  );
}

function ColumnPicker<Row>({ columns, columnVisibility, onColumnVisibilityChange }: Pick<DataTableProps<Row>, "columns" | "columnVisibility" | "onColumnVisibilityChange">) {
  const [query, setQuery] = useState("");
  const shownCount = columns.filter((c) => columnVisibility[c.id] !== false).length;
  const q = query.trim().toLowerCase();
  return (
    <Popover
      label="Columns"
      align="end"
      className="w-64 p-1"
      trigger={{
        content: (
          <>
            <Columns3 className="size-3.5" />
            Columns
            <span className="tabular-nums text-ink-3">
              {shownCount}/{columns.length}
            </span>
          </>
        ),
        className: "press inline-flex h-8 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-surface px-3 text-md font-medium text-ink edge not-disabled:hover:bg-hover",
      }}
    >
      <div className="p-1 pb-1.5">
        <Input aria-label="Search columns" placeholder="Search columns" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {columns
        .filter((c) => !q || c.header.toLowerCase().includes(q))
        .map((c) => {
          const shown = columnVisibility[c.id] !== false;
          return (
            <button
              key={c.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={shown}
              onClick={() => {
                // At least one column stays.
                if (shown && shownCount <= 1) return;
                const vis = { ...columnVisibility };
                if (shown) vis[c.id] = false;
                else delete vis[c.id];
                onColumnVisibilityChange(vis);
              }}
              className="flex w-full cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-left text-md text-ink hover:bg-hover"
            >
              <CheckMark checked={shown} />
              <span className="min-w-0 flex-1 truncate">{c.header}</span>
            </button>
          );
        })}
    </Popover>
  );
}

/* ---------------------------------- Table ---------------------------------- */

export function DataTable<Row>({
  columns,
  rows,
  getRowId,
  total,
  page,
  pageSize,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  filters,
  onFilterChange,
  onResetFilters,
  getFilterOptions,
  onFilterOpen,
  onFilterSearch,
  onFilterMore,
  search,
  columnVisibility,
  onColumnVisibilityChange,
  loading = false,
  error = null,
  onRetry,
  actions,
  noun = "rows",
  caption,
  onRowClick,
}: DataTableProps<Row>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [scrolledX, setScrolledX] = useState(false);

  const visible = useMemo(() => {
    const shown = columns.filter((c) => columnVisibility[c.id] !== false);
    return [...shown.filter((c) => c.frozen), ...shown.filter((c) => !c.frozen)];
  }, [columns, columnVisibility]);

  const widthOf = useCallback((c: DataTableColumn<Row>) => widths[c.id] ?? c.width ?? DEFAULT_WIDTH, [widths]);

  // Pinned columns may take at most this share of the viewport; past it the rest scroll, so there is always room.
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setViewportWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pinnedWidths = visible
    .filter((c) => c.frozen)
    .map(widthOf)
    .join(" ");
  const placed = useMemo(() => {
    const budget = viewportWidth ? viewportWidth * MAX_FROZEN_SHARE : Infinity;
    let left = 0;
    let full = false;
    const out = visible.map((column): Placed<Row> => {
      const pinned = !!column.frozen && !full && (left === 0 || left + widthOf(column) <= budget);
      if (column.frozen && !pinned) full = true;
      const at = pinned ? left : null;
      if (pinned) left += widthOf(column);
      return { column, left: at, isLastFrozen: false };
    });
    const lastFrozen = out.findLastIndex((p) => p.left != null);
    if (lastFrozen >= 0) out[lastFrozen].isLastFrozen = true;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pinnedWidths, viewportWidth]);

  const tableWidth = visible.reduce((sum, c) => sum + widthOf(c), 0);

  // A new page starts at its top.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page, pageSize]);

  const handleSort = useCallback((id: string) => onSortChange({ column: id, direction: sort?.column === id && sort.direction === "desc" ? "asc" : "desc" }), [sort, onSortChange]);
  const handlePick = useCallback((id: string, direction: "asc" | "desc") => onSortChange({ column: id, direction }), [onSortChange]);
  const handleResize = useCallback((id: string, width: number) => setWidths((prev) => ({ ...prev, [id]: width })), []);

  const chips = columns.flatMap((c) =>
    isFilterActive(filters[c.id])
      ? [
          {
            key: c.id,
            label: `${c.header}: ${summarizeFilter(c, filters[c.id])}`,
            onRemove: () => Object.keys(filters[c.id]).forEach((type) => onFilterChange(c.id, type as keyof (typeof filters)[string], undefined)),
          },
        ]
      : [],
  );
  const filtered = chips.length > 0 || !!search?.value.trim();
  // A short list shows only its rows (user, 10-Dec-26): search, column picker and paging appear once it outgrows a page.
  const compact = !filtered && page === 1 && total <= Math.min(pageSize, 10) && !error;

  return (
    <section className="card flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface">
      <div className={cn("flex shrink-0 flex-wrap items-start gap-3 border-b px-3 py-2", compact && !actions && "hidden")}>
        {search && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input
              type="search"
              aria-label={search.label}
              placeholder="Search"
              className="pl-8"
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search.onSubmit?.()}
            />
            {search.pending && <Spinner className="absolute right-2.5 top-1/2 size-3 -translate-y-1/2 text-ink-3" />}
          </div>
        )}
        <div className="flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <Chip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
          ))}
          {filtered && (
            <Button size="sm" variant="ghost" onClick={onResetFilters}>
              Reset filters
            </Button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <ColumnPicker columns={columns} columnVisibility={columnVisibility} onColumnVisibilityChange={onColumnVisibilityChange} />
        </div>
      </div>

      <div className="relative min-h-0">
        {loading && (
          <div role="progressbar" aria-label={`Loading ${noun}`} className="pointer-events-none absolute inset-x-0 top-0 z-(--z-progress) h-0.5 overflow-hidden">
            <div className="h-full w-2/5 animate-progress bg-accent motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" />
          </div>
        )}
        <div
          ref={scrollRef}
          data-sx={scrolledX}
          onScroll={(e) => {
            const next = e.currentTarget.scrollLeft > 0;
            if (next !== scrolledX) setScrolledX(next);
          }}
          className="group/dt max-h-[70vh] overflow-auto overscroll-contain"
        >
          <table
            aria-busy={loading}
            style={{ width: `max(100%, ${tableWidth}px)`, ["--row-hover-bg" as string]: "color-mix(in srgb, var(--surface), var(--ink) 4%)" }}
            className="table-fixed border-separate border-spacing-0 text-md"
          >
            {caption && <caption className="sr-only">{caption}</caption>}
            <colgroup>
              {visible.map((c) => (
                <col key={c.id} style={{ width: widthOf(c) }} />
              ))}
              {/* Takes the width left over, so a narrow table still fills its card and the columns keep their sizes. */}
              <col />
            </colgroup>
            <thead>
              <tr>
                {placed.map(({ column, left, isLastFrozen }) => (
                  <HeaderCell
                    key={column.id}
                    column={column}
                    width={widthOf(column)}
                    left={left}
                    isLastFrozen={isLastFrozen}
                    sortDirection={sort?.column === column.id ? sort.direction : null}
                    onSort={handleSort}
                    onPick={handlePick}
                    onResize={handleResize}
                    state={filters[column.id]}
                    onFilterChange={onFilterChange}
                    getFilterOptions={getFilterOptions}
                    onFilterOpen={onFilterOpen}
                    onFilterSearch={onFilterSearch}
                    onFilterMore={onFilterMore}
                  />
                ))}
                <th aria-hidden className="glass sticky top-0 z-(--z-header) border-b p-0" />
              </tr>
            </thead>
            <Body rows={rows} getRowId={getRowId} scrollRef={scrollRef} placed={placed} loading={loading} onRowClick={onRowClick} />
          </table>
        </div>
        {error ? (
          <div className="grid place-items-center p-8">
            <EmptyState icon={AlertTriangle} tone="bad" title={`Could not load ${noun}`} description={error} action={onRetry && <Button onClick={onRetry}>Try again</Button>} />
          </div>
        ) : (
          rows.length === 0 &&
          !loading && (
            <div className="grid place-items-center p-8">
              <EmptyState icon={SearchX} title={filtered ? `No ${noun} match these filters` : `No ${noun}`} action={filtered && <Button onClick={onResetFilters}>Reset filters</Button>} />
            </div>
          )
        )}
      </div>

      {!compact && <Pagination total={total} page={page} pageSize={pageSize} pageSizeOptions={pageSizeOptions} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} noun={noun} loading={loading} />}
    </section>
  );
}
