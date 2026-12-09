import Link from "next/link";
import { PLANTS, type PlantId } from "@/lib/plants";

/** The pages every plant has, from the same components. A plant's own extra tabs (lib/plants.ts) follow them. */
const SHARED = [
  { path: "/club-run", label: "Club & Run" },
  { path: "/cards", label: "Cards" },
  { path: "/ppc", label: "PPC" },
  { path: "/factory", label: "Factory" },
] as const;
const CONNECTORS = { path: "/connectors", label: "Connectors" } as const;

export type MainPath = (typeof SHARED)[number]["path"] | typeof CONNECTORS.path | (typeof PLANTS)[PlantId]["extraTabs"][number]["path"];

const tab = (on: boolean) => `inline-flex h-8 shrink-0 items-center rounded-control px-2.5 text-label ${on ? "bg-primary-tint font-medium text-primary" : "text-ink-2 hover:bg-ground hover:text-ink"}`;

/**
 * The plant switch, then that plant's pages. On phones the pages take their own line under the switch.
 * `query` is carried on the Cards link, so a chosen card version stays chosen.
 */
export function MainNav({ plant, active, query = "" }: { plant: PlantId; active?: MainPath; query?: string }) {
  const pages = [...SHARED, ...PLANTS[plant].extraTabs, CONNECTORS];
  return (
    <>
      <nav aria-label="Plant" className="flex shrink-0 gap-0.5 rounded-control bg-ground p-0.5 max-sm:mr-auto">
        {/* Company level (baseline top bar: Business Flow | Kharagpur | Dhulagori). */}
        <Link href="/flow" className="inline-flex h-7 items-center rounded-control px-2.5 text-label text-ink-2 hover:text-ink">
          Business Flow
        </Link>
        {Object.values(PLANTS).map((p) => (
          <Link
            key={p.id}
            href={`/${p.id}/club-run`}
            aria-current={p.id === plant ? "true" : undefined}
            className={`inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-label ${p.id === plant ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
          >
            {p.name}
            {p.status === "demo" && <span className="rounded-full bg-critical px-1.5 text-caption font-semibold text-white">Demo</span>}
          </Link>
        ))}
      </nav>
      <nav aria-label={`${PLANTS[plant].name} pages`} className="flex min-w-0 flex-1 gap-1 overflow-x-auto max-sm:order-last max-sm:basis-full">
        {pages.map((t) => (
          <Link
            key={t.path}
            href={`/${plant}${t.path === "/cards" ? `/cards/production${query}` : t.path}`}
            aria-current={t.path === active ? "page" : undefined}
            // Connectors is about the data feeds, not a plant page: it sits at the right end, by the account.
            className={`${tab(t.path === active)} ${t.path === "/connectors" ? "ml-auto" : ""}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
