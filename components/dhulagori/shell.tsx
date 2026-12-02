import type { ReactNode } from "react";
import { AccountMenu } from "@/components/dash/account-menu";
import { MainNav, type MainPath } from "@/components/dash/main-nav";
import type { PlantId } from "@/lib/plants";

/** A page of a plant's extra tabs: the app's top bar, then the page title and its panels. The demo label comes from app/[plant]/layout.tsx. */
export function Shell({ plant, active, title, subtitle, children }: { plant: PlantId; active: MainPath; title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:hidden">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
          <MainNav plant={plant} active={active} />
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-page">{title}</h1>
          {subtitle && <p className="mt-1 text-body text-ink-2">{subtitle}</p>}
        </div>
        {children}
      </main>
    </>
  );
}
