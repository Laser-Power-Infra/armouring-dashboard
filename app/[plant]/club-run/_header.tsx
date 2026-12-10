import { MainNav } from "@/components/dash/main-nav";
import { inboxCount } from "@/lib/cached";
import type { SideItem } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";

/** The Club & Run page shown; its pages are in the sidebar (lib/nav.ts). */
type ClubPage = "" | "/inbox" | "/lots" | "/rules";

/** Top bar of the Club & Run pages; their pages are in the sidebar, the shown page's views under it. New orders carries a red count while any wait (plan 4a). */
export async function ClubRunHeader({ plant, active, views }: { plant: PlantId; active: ClubPage; views?: SideItem[] }) {
  const waiting = await inboxCount(plant);
  const side: Record<string, Partial<SideItem>> = { "/club-run/inbox": { badge: waiting } };
  // A page with views: the views are its sub-items and the one shown is marked, not the page entry too.
  if (views) side[`/club-run${active}`] = { ...side[`/club-run${active}`], children: views, current: false };
  return (
    <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
      <MainNav plant={plant} side={side} />
    </header>
  );
}
