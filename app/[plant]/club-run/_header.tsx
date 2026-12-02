import Link from "next/link";
import { MainNav } from "@/components/dash/main-nav";
import { AccountMenu } from "@/components/dash/account-menu";
import { inboxCount } from "@/lib/cached";
import type { PlantId } from "@/lib/plants";

const TABS = [
  { path: "", label: "Plan" },
  { path: "/inbox", label: "New orders" },
  { path: "/lots", label: "Lots & orders" },
  { path: "/rules", label: "Rules" },
] as const;

/** Top bar of the Club & Run pages, with their sub-tabs. New orders carries a red count while any wait (plan 4a). */
export async function ClubRunHeader({ plant, active }: { plant: PlantId; active: (typeof TABS)[number]["path"] }) {
  const waiting = await inboxCount(plant);
  return (
    <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
        <MainNav plant={plant} active="/club-run" />
        <div className="flex items-center gap-2">
          <AccountMenu />
        </div>
      </div>
      <nav aria-label="Club & Run" className="flex gap-1 overflow-x-auto px-4 pb-2 sm:px-6 print:hidden">
        {TABS.map((t) => (
          <Link
            key={t.path}
            href={`/${plant}/club-run${t.path}`}
            aria-current={t.path === active ? "page" : undefined}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-label ${t.path === active ? "bg-primary-tint font-medium text-primary" : "text-ink-2 hover:bg-ground hover:text-ink"}`}
          >
            {t.label}
            {t.path === "/inbox" && waiting > 0 && (
              <span className="num inline-flex min-w-5 items-center justify-center rounded-full bg-critical px-1.5 text-caption font-semibold text-white" aria-label={`${waiting} waiting`}>
                {waiting}
              </span>
            )}
          </Link>
        ))}
      </nav>
    </header>
  );
}
