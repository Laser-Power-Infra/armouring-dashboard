"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Business Flow pages, Phase A: stages 0–3, the goals (profit, response time, who holds what) and the item chain behind them. */
export const FLOW_PAGES = [
  { href: "/flow", label: "Flow Home" },
  { href: "/flow/profit", label: "Profit by order" },
  { href: "/flow/response", label: "Response time" },
  { href: "/flow/accountability", label: "Who holds what" },
  { href: "/flow/tenders", label: "0 Tenders" },
  { href: "/flow/enquiries", label: "1 Enquiries" },
  { href: "/flow/quotations", label: "2 Quotations" },
  { href: "/flow/contracts", label: "3 Contracts" },
] as const;

export function FlowNav() {
  const path = usePathname();
  return (
    <nav aria-label="Business Flow pages" className="flex gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
      {FLOW_PAGES.map((p) => {
        const on = p.href === "/flow" ? path === "/flow" : path.startsWith(p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={on ? "page" : undefined}
            className={`inline-flex h-8 shrink-0 items-center rounded-control px-2.5 text-label ${on ? "bg-primary-tint font-semibold text-primary" : "text-ink-2 hover:bg-ground hover:text-ink"}`}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
