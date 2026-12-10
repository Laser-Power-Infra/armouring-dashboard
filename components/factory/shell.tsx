import type { ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import { PageHeader } from "@/components/ui/page-header";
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
export function FactoryShell({ plant, title, subtitle, updated, back, actions, views, children }: { plant: PlantId; page: FactoryPage; title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; views?: SideItem[]; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <MainNav plant={plant} sideItems={views} />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6">
        <PageHeader title={title} subtitle={subtitle} updated={updated} back={back} actions={actions} />
        {children}
      </main>
    </>
  );
}
