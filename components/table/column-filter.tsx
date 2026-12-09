"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { Button, CheckMark, Choice, cn, Input, Spinner } from "./ui";
import type { ColumnFilterType, DataTableColumn, DataTableProps, FilterOption, FilterState } from "./types";
import { isFilterActive } from "./types";

// After tender's components/v2/data-table/column-filter.tsx: one column's panel. Kept: contains box, value list
// with counts (searched on the server), yes/no, date range, number range. Dropped: stacked members, extra filters,
// custom filters, presets.

type OnChange = (type: ColumnFilterType, value: unknown | undefined) => void;

/** Text box that reports 300 ms after the last keystroke. */
function DebouncedInput({ value, onCommit, placeholder, autoFocus, label }: { value: string; onCommit: (value: string) => void; placeholder: string; autoFocus?: boolean; label: string }) {
  const [local, setLocal] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setLocal(value);
  }
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
      <Input
        aria-label={label}
        autoFocus={autoFocus}
        value={local}
        placeholder={placeholder}
        className="pl-8"
        onChange={(e) => {
          const next = e.target.value;
          setLocal(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => onCommit(next), 300);
        }}
      />
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("en-IN");

function SelectFilter<Row>({ column, state, onChange, ...p }: { column: DataTableColumn<Row>; state: FilterState | undefined; onChange: OnChange } & FilterProps<Row>) {
  const [query, setQuery] = useState("");
  const selected = state?.select ?? [];
  const loaded = p.getFilterOptions?.(column.id);
  const options = loaded?.options ?? [];
  const toggle = (value: string) => {
    const next = selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
    onChange("select", next.length ? next : undefined);
  };
  // Picked values stay on the list even when the search or "Show more" would hide them.
  const shown: FilterOption[] = [...selected.filter((v) => !options.some((o) => o.value === v)).map((v) => ({ value: v, label: column.optionLabel?.(v) ?? v })), ...options];
  return (
    <div className="flex flex-col gap-2">
      {(query || loaded?.hasMore || options.length > 8) && (
        <DebouncedInput
          label={`Search ${column.header} values`}
          value={query}
          placeholder="Search values"
          onCommit={(text) => {
            setQuery(text);
            p.onFilterSearch?.(column.id, text.trim());
          }}
        />
      )}
      <ul className="-mx-1 flex max-h-64 flex-col overflow-y-auto">
        {shown.map((o) => {
          const on = selected.includes(o.value);
          return (
            <li key={o.value}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(o.value)} className="not-disabled:hover:bg-hover flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left">
                <CheckMark checked={on} />
                <span className={cn("min-w-0 flex-1 wrap-break-word", !o.value && "text-ink-2")}>{o.label}</span>
                {o.count != null && <span className="tabular-nums text-xs text-ink-3">{fmt(o.count)}</span>}
              </button>
            </li>
          );
        })}
        {loaded?.loading && (
          <li className="flex items-center gap-2 px-2 py-1.5 text-ink-3">
            <Spinner /> Loading values
          </li>
        )}
        {loaded?.failed && (
          <li>
            <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-bad not-disabled:hover:bg-hover" onClick={() => p.onFilterSearch?.(column.id, query.trim())}>
              Could not load values. Try again
            </button>
          </li>
        )}
        {!loaded?.loading && !loaded?.failed && shown.length === 0 && <li className="px-2 py-1.5 text-ink-3">No matching values</li>}
        {loaded?.hasMore && !loaded.loading && (
          <li>
            <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-accent not-disabled:hover:bg-hover" onClick={() => p.onFilterMore?.(column.id)}>
              Show more
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function RangeFilter({ state, onChange, type }: { state: FilterState | undefined; onChange: OnChange; type: "date" | "number" }) {
  const ge = state?.range?.ge ?? "";
  const le = state?.range?.le ?? "";
  const set = (next: { ge: string; le: string }) => onChange("range", next.ge || next.le ? next : undefined);
  const field = (which: "ge" | "le", label: string) => (
    <label className="flex flex-1 flex-col gap-1">
      <span className="type-label text-ink-3">{label}</span>
      {type === "date" ? (
        <Input type="date" value={which === "ge" ? ge : le} onChange={(e) => set({ ge, le, [which]: e.target.value })} />
      ) : (
        // Committed on blur or Enter: a half-typed number must not start a request.
        <Input
          type="number"
          inputMode="decimal"
          defaultValue={which === "ge" ? ge : le}
          key={which === "ge" ? ge : le}
          onBlur={(e) => e.target.value !== (which === "ge" ? ge : le) && set({ ge, le, [which]: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      )}
    </label>
  );
  return (
    <div className="flex gap-2">
      {field("ge", type === "date" ? "From" : "Min")}
      {field("le", type === "date" ? "To" : "Max")}
    </div>
  );
}

type FilterProps<Row> = Pick<DataTableProps<Row>, "getFilterOptions" | "onFilterOpen" | "onFilterSearch" | "onFilterMore">;

/** Body of a column's filter popover. Mounted only while open, so mounting is the moment to load its values. */
export function ColumnFilterPanel<Row>({
  column,
  state,
  sortDirection,
  onSort,
  onFilterChange,
  ...p
}: {
  column: DataTableColumn<Row>;
  state: FilterState | undefined;
  sortDirection: "asc" | "desc" | null;
  onSort: (columnId: string, direction: "asc" | "desc") => void;
  onFilterChange: DataTableProps<Row>["onFilterChange"];
} & FilterProps<Row>) {
  const onChange: OnChange = (type, value) => onFilterChange(column.id, type, value);
  const filter = column.filter;

  useEffect(() => {
    if (filter?.type === "select") p.onFilterOpen?.(column.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [column.id]);

  const clear = () => {
    for (const key of Object.keys(state ?? {}) as ColumnFilterType[]) onChange(key, undefined);
  };

  return (
    <div className="flex w-72 flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold">{column.header}</h3>
        {isFilterActive(state) && (
          <Button size="sm" variant="ghost" onClick={clear}>
            Clear
          </Button>
        )}
      </div>
      {column.sortable !== false && (
        <div className="flex gap-1.5">
          {(["asc", "desc"] as const).map((dir) => (
            <Button key={dir} size="sm" variant={sortDirection === dir ? "primary" : "secondary"} aria-pressed={sortDirection === dir} icon={dir === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />} onClick={() => onSort(column.id, dir)}>
              {dir === "asc" ? "Ascending" : "Descending"}
            </Button>
          ))}
        </div>
      )}
      {column.search && <DebouncedInput autoFocus label={`Search ${column.header}`} value={state?.text ?? ""} placeholder="Contains" onCommit={(text) => onChange("text", text.trim() || undefined)} />}
      {filter?.type === "select" && <SelectFilter column={column} state={state} onChange={onChange} {...p} />}
      {filter?.type === "boolean" && (
        <Choice<boolean | null>
          label="Value"
          options={[
            { label: "Any", value: null },
            { label: filter.words?.[0] || "Yes", value: true },
            { label: filter.words?.[1] || "No", value: false },
          ]}
          value={state?.boolean ?? null}
          onChange={(next) => onChange("boolean", next ?? undefined)}
        />
      )}
      {filter?.type === "dateRange" && <RangeFilter state={state} onChange={onChange} type="date" />}
      {filter?.type === "numberRange" && <RangeFilter state={state} onChange={onChange} type="number" />}
    </div>
  );
}

/** One-line description of a column's active filter, for its chip. */
export function summarizeFilter<Row>(column: DataTableColumn<Row>, state: FilterState): string {
  const parts: string[] = [];
  if (state.text) parts.push(`contains "${state.text}"`);
  if (state.select?.length) {
    const labels = state.select.map((v) => column.optionLabel?.(v) ?? v);
    parts.push(labels.length > 2 ? `${labels.slice(0, 2).join(", ")} +${labels.length - 2}` : labels.join(", "));
  }
  if (state.boolean != null) {
    const words = column.filter?.type === "boolean" ? column.filter.words : undefined;
    parts.push(state.boolean ? words?.[0] || "Yes" : words?.[1] || "No");
  }
  const { ge, le } = state.range ?? {};
  const show = (v: string) => (column.filter?.type === "dateRange" ? (column.optionLabel?.(v) ?? v) : v);
  if (ge || le) parts.push(ge && le ? `${show(ge)} to ${show(le)}` : ge ? `from ${show(ge)}` : `up to ${show(le!)}`);
  return parts.join(" · ");
}
