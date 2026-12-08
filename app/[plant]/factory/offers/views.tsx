"use client";

import { useState } from "react";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { OfferLinesTable } from "./lines-table";
import { RaisedTable } from "./raised-table";
import { ContractsTable } from "./contracts-table";
import { ReadinessTable } from "./readiness-table";

type Row = Record<string, string | number | null>;
type View = { key: "contracts" | "lines" | "prod-orders" | "raised" | "readiness"; label: string; note: string; columns: SortColumn[]; rows: Row[] };

/** The lists of the Offers page, picked from a left panel; the list shown fits the page width (no sideways scroll). */
export function OffersViews({ views, initialFilters, canEditLines, today, start = "contracts" }: { views: View[]; initialFilters?: Record<string, string>; canEditLines: boolean; today: string; start?: View["key"] }) {
  const [on, setOn] = useState<View["key"]>(start);
  const [open, setOpen] = useState(true);
  const v = views.find((x) => x.key === on) ?? views[0];
  return (
    <div className={`grid gap-4 ${open ? "md:grid-cols-[13rem_minmax(0,1fr)]" : "md:grid-cols-[2.75rem_minmax(0,1fr)]"}`}>
      <nav aria-label="Offer lists" className="flex gap-2 md:sticky md:top-32 md:flex-col md:self-start">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} title={open ? "Hide the panel" : "Show the panel"} className="hidden h-9 items-center gap-2 rounded-control border border-line-2 bg-surface px-3 text-label text-ink-2 hover:bg-ground hover:text-ink md:flex">
          <span aria-hidden>{open ? "«" : "»"}</span>
          <span className={open ? "" : "sr-only"}>{open ? "Hide" : "Show the panel"}</span>
        </button>
        {views.map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => setOn(x.key)}
            aria-current={x.key === on ? "true" : undefined}
            className={`flex flex-1 items-center justify-between gap-2 rounded-control border px-3 py-2.5 text-left text-label md:flex-none ${open ? "" : "md:hidden"} ${x.key === on ? "border-primary bg-primary-tint font-medium text-primary" : "border-line-2 bg-surface text-ink hover:border-ink-3 hover:bg-ground"}`}
          >
            <span>{x.label}</span>
            <span className="num text-caption text-ink-2">{x.rows.length}</span>
          </button>
        ))}
      </nav>
      <section aria-label={v.label} className="min-w-0 space-y-3 rounded-panel border border-line-2 bg-surface p-4">
        <div>
          <h2 className="text-title font-medium text-ink">{v.label}</h2>
          <p className="text-caption text-ink-2">{v.note}</p>
        </div>
        {v.key === "lines" ? (
          <OfferLinesTable columns={v.columns} rows={v.rows} canEdit={canEditLines} today={today} />
        ) : v.key === "raised" ? (
          <RaisedTable columns={v.columns} rows={v.rows} canEdit={canEditLines} />
        ) : v.key === "readiness" ? (
          <ReadinessTable columns={v.columns} rows={v.rows} />
        ) : v.key === "contracts" ? (
          <ContractsTable columns={v.columns} rows={v.rows} canEdit={canEditLines} initialFilters={initialFilters} />
        ) : (
          <SortTable fit label={v.label} columns={v.columns} rows={v.rows} rowKey="key" defaultSort={{ key: "readyOn", dir: "asc" }} empty="No production order recorded against today's proposals." />
        )}
      </section>
    </div>
  );
}
