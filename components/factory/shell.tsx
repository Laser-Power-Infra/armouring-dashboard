import type { ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import { NotConnected } from "@/components/ui/not-connected";
import { PageHeader } from "@/components/ui/page-header";
import { ORDER_CHAIN_PAGES, ORDER_CHAIN_SOURCE, plantNotConnected } from "@/lib/not-connected";
import type { SideItem } from "@/lib/nav";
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

/** A Factory page: the app's top bar (with the page's own views in the sidebar, when it has some), then the page header and its blocks. */
export function FactoryShell({ plant, page, title, subtitle, updated, back, actions, views, children }: { plant: PlantId; page: FactoryPage; title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; views?: SideItem[]; children: ReactNode }) {
  // A plant without its ERP / SFG order chain connected (Dhulagori, demo) says so instead of showing zeros.
  const missing = ORDER_CHAIN_PAGES.includes(page) ? plantNotConnected(plant, ORDER_CHAIN_SOURCE) : null;
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <MainNav plant={plant} sideItems={missing ? undefined : views} />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6">
        <PageHeader title={title} subtitle={subtitle} updated={updated} back={back} actions={actions} />
        {missing ? <NotConnected message={missing} /> : children}
      </main>
    </>
  );
}
