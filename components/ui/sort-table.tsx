"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { km } from "@/lib/format";
import { Button } from "./button";
import { SearchInput, Select } from "./field";
import { Badge } from "./panel";

type Tone = "critical" | "warning" | "good" | "neutral";
type Value = string | number | null;

export type SortColumn = {
  key: string;
  label: string;
  /** text: searched, and filtered by a dropdown when `filter`; number: right-aligned, sorted as a number. */
  kind: "text" | "number";
  filter?: boolean;
  format?: "km" | "num";
  /** The cell links to `${href}/${value}` (e.g. an order page). */
  href?: string;
  /** With `href`: link by this field of the row instead of the cell's own value (e.g. an id behind a readable label). */
  hrefKey?: string;
  /** The cell is a status word: its badge colour by value. Status is always a word, never colour alone. */
  tones?: Record<string, Tone>;
  /** With `fit`: the column's share of the table width, e.g. "6%". Columns without one share what is left. */
  width?: string;
};

const PAGE = 50;
const cell = "h-11 border-b border-r border-line-2 px-3";
const head = "h-9 whitespace-nowrap border-b border-r border-line-2 bg-ground px-0 text-caption font-normal text-ink-2";

const cmp = (a: Value, b: Value) => {
  // Blanks always last, whichever way the column is sorted (handled by the caller's sign).
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a ?? "").localeCompare(String(b ?? ""), "en-IN", { numeric: true, sensitivity: "base" });
};
const blank = (v: Value) => v === null || v === "";

/**
 * A table sorted, searched and filtered in the browser: for the Factory lists, which hold one plant's orders or
 * drawings (hundreds of rows, not the dashboard's server-paged tables). Every column sorts; text columns marked
 * `filter` get a dropdown of their values.
 */
export function SortTable({
  label,
  columns,
  rows,
  rowKey,
  defaultSort,
  initialFilters,
  empty = "Nothing to show.",
  action,
  fit = false,
}: {
  label: string;
  columns: SortColumn[];
  rows: Record<string, Value>[];
  rowKey: string;
  defaultSort?: { key: string; dir: "asc" | "desc" };
  /** Filters set on arrival (e.g. from a link on Factory home); the reader can clear them. */
  initialFilters?: Record<string, string>;
  empty?: string;
  /** A last column of buttons for each row. Only from a client component: a function cannot come from the server. */
  action?: { label: string; render: (row: Record<string, Value>) => ReactNode };
  /** Fit the page width: headings and cells wrap instead of scrolling sideways. */
  fit?: boolean;
}) {
  const cellCls = fit ? "border-b border-r border-line-2 px-1.5 py-1.5 align-top [overflow-wrap:anywhere]" : cell;
  const headCls = fit ? "border-b border-r border-line-2 bg-ground px-0 align-bottom text-caption font-normal text-ink-2" : head;
  const [sort, setSort] = useState(defaultSort ?? null);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>(initialFilters ?? {});
  const [shown, setShown] = useState(PAGE);

  const options = useMemo(
    // A filter set from a link keeps its option even when no row has that value, so the dropdown never hides it.
    () => Object.fromEntries(columns.filter((c) => c.filter).map((c) => [c.key, [...new Set([...rows.map((r) => String(r[c.key] ?? "")), ...(initialFilters?.[c.key] ? [initialFilters[c.key]] : [])])].sort((a, b) => cmp(a, b))])),
    [columns, rows, initialFilters],
  );

  const view = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const text = columns.filter((c) => c.kind === "text");
    const out = rows.filter(
      (r) =>
        Object.entries(filters).every(([k, v]) => !v || String(r[k] ?? "") === v) &&
        words.every((w) => text.some((c) => String(r[c.key] ?? "").toLowerCase().includes(w))),
    );
    if (sort) {
      const sign = sort.dir === "asc" ? 1 : -1;
      out.sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        if (blank(x) || blank(y)) return blank(x) === blank(y) ? 0 : blank(x) ? 1 : -1;
        return sign * cmp(x, y);
      });
    }
    return out;
  }, [rows, columns, filters, q, sort]);

  const filtered = !!q.trim() || Object.values(filters).some(Boolean);
  const reset = () => (setQ(""), setFilters({}), setShown(PAGE));
  const toggle = (key: string, kind: SortColumn["kind"]) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: kind === "number" ? "desc" : "asc" }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <SearchInput value={q} onChange={(v) => (setQ(v), setShown(PAGE))} label={`Search ${label}`} className="w-full sm:w-64" />
        {columns
          .filter((c) => c.filter)
          .map((c) => (
            <Select
              key={c.key}
              aria-label={`Filter by ${c.label}`}
              value={filters[c.key] ?? ""}
              onChange={(e) => (setFilters((f) => ({ ...f, [c.key]: e.target.value })), setShown(PAGE))}
              className="w-full sm:w-auto sm:min-w-40"
            >
              <option value="">{`All: ${c.label}`}</option>
              {options[c.key].map((o) => (
                <option key={o} value={o}>
                  {o || "(blank)"}
                </option>
              ))}
            </Select>
          ))}
        {filtered && (
          <Button variant="quiet" onClick={reset}>
            Clear filters
          </Button>
        )}
        <span role="status" className="ml-auto text-label text-ink-2">
          {view.length === rows.length ? `${rows.length} rows` : `${view.length} of ${rows.length} rows`}
        </span>
      </div>
      <div className={`${fit ? "h-[65vh] overflow-y-auto [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 " : "overflow-x-auto "}border-l border-t border-line-2`}>
        <table className={`w-full border-separate border-spacing-0 text-left ${fit ? "table-fixed text-caption" : "text-label"}`}>
          <thead>
            <tr>
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} className={headCls} style={fit && c.width ? { width: c.width } : undefined} aria-sort={on ? (sort!.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <button
                      type="button"
                      onClick={() => toggle(c.key, c.kind)}
                      className={`flex w-full items-center gap-1 hover:text-ink ${fit ? "min-h-9 px-1.5 py-1 text-left [overflow-wrap:anywhere]" : "h-9 px-3"} ${c.kind === "number" ? "justify-end" : ""} ${on ? "font-medium text-ink" : ""}`}
                    >
                      {c.label}
                      <span aria-hidden className="w-3 text-center">{on ? (sort!.dir === "asc" ? "↑" : "↓") : ""}</span>
                    </button>
                  </th>
                );
              })}
              {action && <th className={`${headCls} px-1.5`} style={fit ? { width: "9%" } : undefined}>{action.label}</th>}
            </tr>
          </thead>
          <tbody>
            {view.slice(0, shown).map((r) => (
              <tr key={String(r[rowKey])} className="hover:bg-ground">
                {columns.map((c) => (
                  <td key={c.key} className={`${cellCls} ${c.kind === "number" ? `num text-right ${fit ? "" : "whitespace-nowrap"}` : ""}`}>
                    <CellValue c={c} v={r[c.key]} row={r} wrap={fit} />
                  </td>
                ))}
                {action && <td className={`${cellCls} ${fit ? "" : "whitespace-nowrap"}`}>{action.render(r)}</td>}
              </tr>
            ))}
            {view.length === 0 && (
              <tr>
                <td className={`${cellCls} text-ink-2`} colSpan={columns.length + (action ? 1 : 0)}>
                  {filtered ? "No rows match the search or filters." : empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {view.length > shown && (
        <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, view.length - shown)} more</Button>
      )}
    </div>
  );
}

function CellValue({ c, v, row, wrap }: { c: SortColumn; v: Value; row: Record<string, Value>; wrap: boolean }) {
  if (blank(v)) return <span className="text-ink-3">–</span>;
  const text = typeof v === "number" ? (c.format === "km" ? km(v, 2) : v.toLocaleString("en-IN")) : v;
  if (c.tones) return <Badge tone={c.tones[String(v)] ?? "neutral"} wrap={wrap}>{text}</Badge>;
  if (c.href)
    return (
      <Link href={`${c.href}/${encodeURIComponent(String(c.hrefKey ? row[c.hrefKey] : v))}`} className="font-medium text-primary hover:underline">
        {text}
      </Link>
    );
  return <>{text}</>;
}
