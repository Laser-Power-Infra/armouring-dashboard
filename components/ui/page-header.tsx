import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { InfoTip } from "./info-tip";

/**
 * The top of a page: title, the explanation behind an info icon, one muted "Updated …" line, and the page's few actions
 * on the right (user, 10-Dec-26: titles stay short; explanations and data times step back).
 */
export function PageHeader({ title, subtitle, updated, back, actions }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">
        {back && (
          <Link href={back.href} className="press -ml-1 mb-1 inline-flex h-7 items-center gap-0.5 rounded-sm pr-2 text-md text-ink-2 hover:text-ink">
            <ChevronLeft className="size-4" aria-hidden />
            {back.label}
          </Link>
        )}
        <div className="flex items-center gap-1.5">
          <h1 className="text-page">{title}</h1>
          {subtitle && <InfoTip label={title}>{subtitle}</InfoTip>}
        </div>
        {updated && <p className="num mt-0.5 text-sm text-ink-3">Updated {updated}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
