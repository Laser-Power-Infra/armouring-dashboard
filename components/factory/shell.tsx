import Link from "next/link";
import type { ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import type { PlantId } from "@/lib/plants";

export const FACTORY_PAGES = [
  { path: "", label: "Home" },
  { path: "/items", label: "Ordered items" },
  { path: "/mc", label: "MC to production order" },
  { path: "/bom", label: "BOM checks" },
  { path: "/cost", label: "Stage cost" },
  { path: "/offers", label: "Offers to raise" },
  { path: "/di", label: "Inspection to DI" },
  { path: "/orders", label: "Orders" },
  { path: "/material", label: "Material in" },
  { path: "/steel", label: "Steel to bobbin" },
  { path: "/samples", label: "Cut-section" },
  { path: "/drawings", label: "Drawings" },
  { path: "/mails", label: "Order mails" },
] as const;
export type FactoryPage = (typeof FACTORY_PAGES)[number]["path"];

/** A Factory page: the app's top bar, the Factory pages, then the page title. Phone-first: entry happens on the floor. */
export function FactoryShell({ plant, page, title, subtitle, back, wide = false, children }: { plant: PlantId; page: FactoryPage; title: string; subtitle?: ReactNode; back?: { href: string; label: string }; wide?: boolean; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:hidden">
        <MainNav plant={plant} active="/factory" />
      </header>
      <main className={`mx-auto w-full ${wide ? "" : "max-w-[1400px] "}flex-1 space-y-5 px-4 py-6 sm:px-6`}>
        <div>
          {back && (
            <Link href={back.href} className="mb-2 inline-flex h-8 items-center text-label text-primary hover:underline">
              ← {back.label}
            </Link>
          )}
          <h1 className="text-page">{title}</h1>
          {subtitle && <p className="mt-1 text-body text-ink-2">{subtitle}</p>}
        </div>
        {children}
      </main>
    </>
  );
}
