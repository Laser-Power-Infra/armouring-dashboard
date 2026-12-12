import type { ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import { PageHeader } from "@/components/ui/page-header";
import type { PlantId } from "@/lib/plants";

/** Top bar and page header of the Drum purchase pages; their pages are in the sidebar (lib/nav.ts). */
export function DrumShell({ plant, title, subtitle, updated, children }: { plant: PlantId; title: string; subtitle: ReactNode; updated?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
        <MainNav plant={plant} />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader title={title} subtitle={subtitle} updated={updated} />
        {children}
      </main>
    </>
  );
}
