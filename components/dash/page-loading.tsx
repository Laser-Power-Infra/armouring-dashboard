"use client";

import { useParams } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { PLANTS, type PlantId } from "@/lib/plants";
import { PageTabs, Sidebar } from "./sidebar";
import { StageTabs } from "./stage-tabs";

/**
 * The loading screen of a page (its loading.tsx): the real top bar, sidebar and tab row at once — the clicked entry already
 * marked, so nobody clicks again — then grey blocks in the page's own layout until its data arrives. Build a page's screen
 * from the blocks below in the order the page shows its parts.
 */
export function PageLoading({ title = true, actions = 0, back = false, style, children }: { title?: boolean; actions?: number; back?: boolean; style?: CSSProperties; children: ReactNode }) {
  const p = useParams<{ plant?: string }>().plant;
  const plant = (p && p in PLANTS ? p : "kgp") as PlantId;
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <div className="topbar">
          <StageTabs plant={plant} account={<span className="size-9 animate-pulse rounded-control bg-white/20 motion-reduce:animate-none" />} />
          <Suspense fallback={null}>
            <Sidebar plant={plant} />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <PageTabs plant={plant} />
        </Suspense>
      </header>
      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6" style={style} aria-busy>
        {title && <SkHeader actions={actions} back={back} />}
        {children}
        <span className="sr-only" role="status">
          Loading
        </span>
      </main>
    </>
  );
}

const bar = "animate-pulse rounded-sm bg-line-2 motion-reduce:animate-none";

/** Page title (and its back link, its action buttons on the right). */
export function SkHeader({ actions = 0, back = false }: { actions?: number; back?: boolean }) {
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 space-y-2">
        {back && <div className={`${bar} h-4 w-24`} />}
        <div className={`${bar} h-7 w-64 max-w-full`} />
        <div className={`${bar} h-3.5 w-40`} />
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <div key={i} className={`${bar} h-9 w-24 rounded-control`} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A row of number tiles (KPIs). */
export function SkTiles({ n = 4 }: { n?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="space-y-2 rounded-panel border border-line bg-surface p-4">
          <div className={`${bar} h-3.5 w-24`} />
          <div className={`${bar} h-7 w-16`} />
        </div>
      ))}
    </div>
  );
}

/** A titled block (Panel) holding lines, a chart or anything else. */
export function SkPanel({ lines = 4, height, children }: { lines?: number; height?: number; children?: ReactNode }) {
  return (
    <section>
      <div className={`${bar} mb-3 h-5 w-48`} />
      {children ?? (height ? <div className={`${bar} w-full rounded-panel`} style={{ height }} /> : <SkLines n={lines} />)}
    </section>
  );
}

/** Text lines of ragged width. */
export function SkLines({ n = 3 }: { n?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`${bar} h-4`} style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

/** The shared table (components/table): search and filter bar, header row, rows, pager. */
export function SkTable({ rows = 10, cols = 6, toolbar = true }: { rows?: number; cols?: number; toolbar?: boolean }) {
  return (
    <div className="space-y-3">
      {toolbar && (
        <div className="flex items-center gap-2">
          <div className={`${bar} h-9 w-64 max-w-full rounded-control`} />
          <div className={`${bar} h-9 w-20 rounded-control`} />
          <div className="flex-1" />
          <div className={`${bar} h-9 w-9 rounded-control`} />
        </div>
      )}
      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex gap-4 border-b border-line bg-ground px-3 py-2.5">
          {Array.from({ length: cols }, (_, c) => (
            <div key={c} className={`${bar} h-3.5 flex-1`} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex gap-4 border-b border-line-2 px-3 py-3 last:border-0">
            {Array.from({ length: cols }, (_, c) => (
              <div key={c} className={`${bar} h-3.5 flex-1`} style={{ opacity: 1 - c * 0.08 }} />
            ))}
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <div className={`${bar} h-8 w-40 rounded-control`} />
      </div>
    </div>
  );
}

/** Label / value pairs of a record's detail page. */
export function SkFields({ n = 8 }: { n?: number }) {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <div className={`${bar} h-3 w-20`} />
          <div className={`${bar} h-4 w-32`} />
        </div>
      ))}
    </div>
  );
}

/** A printed document (production card): a sheet with its grid. */
export function SkSheet({ rows = 14 }: { rows?: number }) {
  return (
    <div className="space-y-2 rounded-panel border border-line bg-surface p-4">
      <div className={`${bar} mx-auto h-6 w-72 max-w-full`} />
      <div className={`${bar} mx-auto mb-4 h-3.5 w-48`} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${bar} h-6 w-full`} style={{ opacity: i % 2 ? 0.7 : 1 }} />
      ))}
    </div>
  );
}
