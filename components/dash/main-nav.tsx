import Link from "next/link";
import type { PlantId } from "@/lib/plants";
import { AccountMenu } from "./account-menu";
import { StageTabs } from "./stage-tabs";

/** Kept for the pages that still name their place; the tabs now follow the URL (lib/nav.ts). */
export type MainPath = string;

/**
 * Top of every page in the v3 design (tender executive dashboard, components/v3/shell/app-shell.tsx): the navy bar with the
 * account, the 8 stage tabs, then the active stage's sub-tabs. `query` is carried on the Cards links, so a chosen card
 * version stays chosen. `active` is no longer needed and is ignored.
 */
export function MainNav({ plant, query = "" }: { plant: PlantId; active?: MainPath; query?: string }) {
  return (
    <div className="flex w-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2.5 bg-accent px-4 text-on-accent">
        <Link href={`/${plant}/club-run`} className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-sm bg-on-accent font-display text-3xs font-extrabold text-accent">LPIL</span>
          <span className="font-display font-extrabold tracking-[0.06em]">ORDER TO DISPATCH</span>
        </Link>
        <Link href="/flow" className="ml-4 text-label opacity-80 hover:opacity-100">Business Flow</Link>
        {/* A light-surface button: it needs ink, not the bar's white. */}
        <span className="ml-auto text-ink">
          <AccountMenu />
        </span>
      </div>
      <StageTabs plant={plant} query={query} />
    </div>
  );
}
