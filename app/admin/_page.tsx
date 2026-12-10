import type { ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import type { SideExtra } from "@/components/dash/sidebar";
import { PageHeader } from "@/components/ui/page-header";

/**
 * An admin page (proxy.ts keeps /admin to signed-in admins): the app's top bar with the admin pages in its sidebar, then
 * the page header. Per page, not a layout, so a page can put its own views under its sidebar entry.
 */
export function AdminPage({ title, subtitle, side, actions, children }: { title: string; subtitle?: ReactNode; side?: SideExtra; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line-2 bg-surface">
        <MainNav plant="kgp" side={side} />
      </header>
      <main className="w-full flex-1 space-y-6 overflow-x-auto px-4 py-6 sm:px-6">
        <PageHeader title={title} subtitle={subtitle} actions={actions} />
        {children}
      </main>
    </>
  );
}
