import type { ReactNode } from "react";

// After tender's components/v2/data-table/types.ts, cut to what this app uses.

export type FilterOption = { value: string; label: string; count?: number };

/** A column's whole filter: any of its parts may be set. */
export type FilterState = {
  select?: string[];
  text?: string;
  boolean?: boolean;
  /** Inclusive; "YYYY-MM-DD" for dates, a number as typed otherwise. */
  range?: { ge?: string; le?: string };
};
export type ColumnFilterType = keyof FilterState;

export type ColumnFilter =
  /** Values with counts, loaded from the server through `getFilterOptions`. */
  | { type: "select" }
  | { type: "boolean"; words?: readonly [string, string] }
  | { type: "dateRange" }
  | { type: "numberRange" };

/**
 * Everything specific to a page lives here: what a cell shows and how the column filters.
 * The table itself knows none of it.
 */
export interface DataTableColumn<Row> {
  /** Row key and the id the server filters and sorts by. */
  id: string;
  header: string;
  width?: number;
  align?: "right";
  /** Pinned to the left edge. */
  frozen?: boolean;
  sortable?: boolean;
  /** A "contains" box in the column's panel. */
  search?: boolean;
  filter?: ColumnFilter;
  /** How a filter value reads in the list and in its chip. */
  optionLabel?: (value: string) => string;
  cell?: (row: Row) => ReactNode;
  /** Plain text for the default cell; defaults to `String(row[id])`. */
  text?: (row: Row) => string;
}

export interface SortState {
  column: string;
  direction: "asc" | "desc";
}

export interface FilterOptions {
  options: FilterOption[] | null;
  loading: boolean;
  failed?: boolean;
  hasMore?: boolean;
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  getRowId: (row: Row, index: number) => string;

  total: number;
  page: number;
  pageSize: number;
  pageSizeOptions: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;

  sort: SortState | null;
  onSortChange: (sort: SortState) => void;

  filters: Record<string, FilterState>;
  /** `undefined` clears that part of the column's filter. */
  onFilterChange: (columnId: string, type: ColumnFilterType, value: unknown | undefined) => void;
  /** Clears the column filters and the search. */
  onResetFilters: () => void;
  getFilterOptions?: (columnId: string) => FilterOptions;
  /** A select filter's panel opened: the moment to fetch its values. */
  onFilterOpen?: (columnId: string) => void;
  /** The value list's own search box (asks the server again). */
  onFilterSearch?: (columnId: string, query: string) => void;
  onFilterMore?: (columnId: string) => void;

  /** The search box over the whole table; omitted = none. */
  search?: { value: string; onChange: (value: string) => void; onSubmit?: () => void; pending?: boolean; label: string };

  /** `false` hides a column; anything else shows it. */
  columnVisibility: Record<string, boolean>;
  onColumnVisibilityChange: (visibility: Record<string, boolean>) => void;

  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Controls placed beside the column picker. */
  actions?: ReactNode;
  noun?: string;
  /** Accessible name of the table. */
  caption?: string;
  /** A click on a row (not on a link, button or field in it) opens it. */
  onRowClick?: (row: Row) => void;
}

export function isFilterActive(state: FilterState | undefined): boolean {
  if (!state) return false;
  return !!state.text || !!state.select?.length || state.boolean != null || !!state.range?.ge || !!state.range?.le;
}
