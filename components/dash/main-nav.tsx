import { Suspense } from "react";
import type { SideItem } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";
import { AccountMenu } from "./account-menu";
import { PageTabs, Sidebar, type SideExtra } from "./sidebar";
import { StageTabs } from "./stage-tabs";

/** Kept for the pages that still name their place; the tabs now follow the URL (lib/nav.ts). */
export type MainPath = string;

/**
 * Top of every page: the blue bar with the logo and the 8 stages (stage-tabs.tsx), the sidebar with the stage's
 * sub-processes and their sub-tabs, and a tab row for a sub-tab's own pages (sidebar.tsx). `query` is carried on the Cards links, so a chosen
 * card version stays chosen; `side` adds counts or sub-items to sidebar entries; `sideItems` gives a page without configured entries its own (its views). `active` is ignored.
 */
export function MainNav({ plant, query = "", side, sideItems }: { plant: PlantId; active?: MainPath; query?: string; side?: SideExtra; sideItems?: SideItem[] }) {
  return (
    <>
      <div className="topbar">
        <StageTabs plant={plant} query={query} account={<AccountMenu />} />
        <Suspense fallback={null}>
          <Sidebar plant={plant} query={query} extra={side} items={sideItems} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <PageTabs plant={plant} query={query} extra={side} items={sideItems} />
      </Suspense>
    </>
  );
}
