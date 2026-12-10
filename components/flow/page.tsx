import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";

/** A Business Flow page: the page header, then its blocks. */
export function FlowPage({ title, subtitle, updated, back, actions, children }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6">
      <PageHeader title={title} subtitle={subtitle} updated={updated} back={back} actions={actions} />
      {children}
    </main>
  );
}

/** A segmented row of links (period, grouping, filters): plain links, so it works without JavaScript. */
export function LinkSwitch({ label, options, current }: { label: string; options: { value: string; label: string; href: string }[]; current: string }) {
  return (
    <nav aria-label={label} className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-label text-ink-2">{label}</span>
      <span className="inline-flex flex-wrap gap-0.5 rounded-control bg-ground p-0.5">
        {options.map((o) => (
          <Link
            key={o.value}
            href={o.href}
            aria-current={o.value === current ? "true" : undefined}
            className={`inline-flex h-7 items-center rounded-control px-2.5 text-label ${o.value === current ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
          >
            {o.label}
          </Link>
        ))}
      </span>
    </nav>
  );
}

/** A red-flag count: word and icon, never colour alone. Zero reads as plain "None". */
export function RedCount({ n, word = "red" }: { n: number; word?: string }) {
  if (!n) return <span className="text-caption text-ink-2">No {word}</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-control bg-critical-bg px-1.5 py-0.5 text-caption font-semibold text-critical">
      <span aria-hidden>!</span>
      {n.toLocaleString("en-IN")} {word}
    </span>
  );
}
