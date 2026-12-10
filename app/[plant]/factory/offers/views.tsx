"use client";

import { useState } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { OfferLinesTable } from "./lines-table";
import { RaisedTable } from "./raised-table";
import { ContractsTable } from "./contracts-table";
import { ReadinessTable } from "./readiness-table";

export type ViewKey = "contracts" | "lines" | "prod-orders" | "raised" | "readiness";
type View = { key: ViewKey; label: string; note: string; count: number; table: ServerDataTableProps };

/** The lists of the Offers page, picked from a left panel. */
export function OffersViews({ views, canEditLines, today, start = "contracts" }: { views: View[]; canEditLines: boolean; today: string; start?: ViewKey }) {
  const [on, setOn] = useState<ViewKey>(start);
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
            <span className="num text-caption text-ink-2">{x.count}</span>
          </button>
        ))}
      </nav>
      <section aria-label={v.label} className="min-w-0 space-y-3 rounded-panel border border-line-2 bg-surface p-4">
        <div>
          <h2 className="text-title font-medium text-ink">{v.label}</h2>
          <p className="text-caption text-ink-2">{v.note}</p>
        </div>
        {v.key === "lines" ? (
          <OfferLinesTable table={v.table} canEdit={canEditLines} today={today} />
        ) : v.key === "raised" ? (
          <RaisedTable table={v.table} canEdit={canEditLines} />
        ) : v.key === "readiness" ? (
          <ReadinessTable table={v.table} />
        ) : v.key === "contracts" ? (
          <ContractsTable table={v.table} canEdit={canEditLines} />
        ) : (
          <ServerDataTable {...v.table} />
        )}
      </section>
    </div>
  );
}
