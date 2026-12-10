import type { ReactNode } from "react";
import { MainNav, type MainPath } from "@/components/dash/main-nav";
import { PageHeader } from "@/components/ui/page-header";
import type { SideItem } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";

/** A page of a plant's extra tabs: the app's top bar, then the page header and its blocks. The demo label comes from app/[plant]/layout.tsx. */
export function Shell({ plant, title, subtitle, updated, actions, views, children }: { plant: PlantId; active?: MainPath; title: string; subtitle?: ReactNode; updated?: ReactNode; actions?: ReactNode; views?: SideItem[]; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <MainNav plant={plant} sideItems={views} />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6">
        <PageHeader title={title} subtitle={subtitle} updated={updated} actions={actions} />
        {children}
      </main>
    </>
  );
}
