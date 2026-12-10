import type { ReactNode } from "react";
import type { AsOf as AsOfValue } from "@/lib/dashboard/data";
import { dateTime } from "@/lib/format";
import { InfoTip } from "./info-tip";

/**
 * One dashboard block: its title, the explanation behind an info icon, its own "data as of" time (md §4, §7.4), then its
 * content. No box of its own: a table inside is the only card (user, 10-Dec-26).
 */
export function Panel({
  id,
  title,
  subtitle,
  asOf,
  aside,
  children,
  className = "",
}: {
  id?: string;
  title: string;
  subtitle?: ReactNode;
  asOf?: AsOfValue;
  /** Controls that act on the block, at the right of its title. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={id && `${id}-title`} className={`@container scroll-mt-28 ${className}`}>
      <header className="mb-3 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
        <h2 id={id && `${id}-title`} className="text-title">
          {title}
        </h2>
        {subtitle && <InfoTip label={title}>{subtitle}</InfoTip>}
        {asOf && (
          <span className="ml-auto">
            <AsOf asOf={asOf} />
          </span>
        )}
        {aside && <div className={`${asOf ? "" : "ml-auto "}flex items-center gap-2`}>{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** "Data as of": stale data says so in words, not only in red. */
export function AsOf({ asOf }: { asOf: AsOfValue }) {
  if (!asOf.at) return <span className="text-caption text-ink-3">Not loaded yet</span>;
  return (
    <span className={`num text-caption ${asOf.stale ? "text-critical" : "text-ink-3"}`} title={asOf.stale ? `Older than ${asOf.staleHours} hours` : undefined}>
      {asOf.stale ? "Out of date: " : "Updated "}
      {dateTime(asOf.at)}
    </span>
  );
}

/** A labelled figure. `headline` is sized to be read from across the meeting room. */
export function Stat({
  label,
  value,
  unit,
  note,
  tone,
  size = "figure",
}: {
  label: string;
  value: string;
  unit?: string;
  note?: ReactNode;
  /** idle: a machine with no work has its own colour (md §7.4) */
  tone?: "critical" | "warning" | "idle";
  size?: "figure" | "headline";
}) {
  return (
    <div className="min-w-0">
      <div className="text-label text-ink-2">{label}</div>
      <div className={`num mt-1 ${size === "headline" ? "text-headline" : "text-figure"} ${tone === "critical" ? "text-critical" : tone === "warning" ? "text-warning" : tone === "idle" ? "text-secondary" : ""}`}>
        {value}
        {unit && <span className="ml-1.5 text-body font-medium tracking-normal text-ink-2">{unit}</span>}
      </div>
      {note && <div className="mt-1 text-label text-ink-2">{note}</div>}
    </div>
  );
}

const tones = {
  critical: "bg-critical-bg text-critical",
  warning: "bg-warning-bg text-warning",
  good: "bg-good-bg text-good",
  neutral: "bg-ground text-ink-2",
} as const;

export function Badge({ tone, children, wrap = false }: { tone: keyof typeof tones; children: ReactNode; wrap?: boolean }) {
  return <span className={`inline-flex items-center ${wrap ? "" : "whitespace-nowrap "}rounded-control px-1.5 py-0.5 text-caption ${tones[tone]}`}>{children}</span>;
}
