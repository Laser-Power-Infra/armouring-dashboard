import type { ReactNode } from "react";

/** One block: title, optional subtitle and right-hand note, then its content. */
export function Panel({ title, subtitle, aside, children, className = "" }: { title: string; subtitle?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-panel border border-line-2 bg-surface p-5 sm:p-6 ${className}`}>
      <header className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h2 className="text-title">{title}</h2>
          {subtitle && <p className="mt-0.5 text-label text-ink-2">{subtitle}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Stat({ label, value, unit, note, tone }: { label: string; value: string; unit?: string; note?: ReactNode; tone?: "critical" | "warning" }) {
  return (
    <div className="min-w-0">
      <div className="text-label text-ink-2">{label}</div>
      <div className={`num mt-1 text-figure ${tone === "critical" ? "text-critical" : tone === "warning" ? "text-warning" : ""}`}>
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
  info: "bg-primary-tint text-primary",
} as const;

export function Badge({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-control px-1.5 py-0.5 text-caption ${tones[tone]}`}>{children}</span>;
}

/** Every figure says where it came from (MD's mail, point 2). */
export const Src = ({ s }: { s: "ERP" | "Grid" }) => <Badge tone={s === "ERP" ? "info" : "neutral"}>{s}</Badge>;

/** A plain table: header row, body rows. Wide tables scroll inside their block, never the page. */
export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
      <table className="w-full border-collapse text-label">
        <thead>
          <tr className="border-b border-line text-left text-caption text-ink-2">
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap py-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line-2 [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
