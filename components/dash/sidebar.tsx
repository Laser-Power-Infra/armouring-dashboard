"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  BookOpen, CalendarDays, ChevronRight, CircleHelp, CreditCard, Cylinder, Factory, FileSignature, FileText, History, House, Inbox, Layers,
  Mail, MessageSquare, PanelLeftClose, PanelLeftOpen, Timer, Trophy, UserCheck, UserCog, Users, Wrench, type LucideIcon,
} from "lucide-react";
import { pathOf, sideActive, sideFor, type IconName, type SideItem } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";
import { cn } from "@/components/table/ui";

const ICONS: Record<IconName, LucideIcon> = {
  factory: Factory, users: Users, cylinder: Cylinder, wrench: Wrench, book: BookOpen, calendar: CalendarDays, inbox: Inbox,
  layers: Layers, home: House, trophy: Trophy, timer: Timer, "user-check": UserCheck, "file-text": FileText, mail: Mail,
  "file-signature": FileSignature, message: MessageSquare, help: CircleHelp, "user-cog": UserCog, card: CreditCard, history: History,
};

// Collapsed state lives on <html data-sidebar>, set before paint by the root layout's script (no flash), and in localStorage.
const subscribe = (fn: () => void) => {
  const o = new MutationObserver(fn);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => o.disconnect();
};
const useCollapsed = () => useSyncExternalStore(subscribe, () => document.documentElement.dataset.sidebar === "collapsed", () => false);
function setCollapsed(c: boolean) {
  if (c) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try {
    localStorage.setItem("sidebar", c ? "collapsed" : "open");
  } catch {}
}

/** Page-given additions to the sidebar entries, by entry path: a count, sub-items, or which is current. */
export type SideExtra = Record<string, Partial<Pick<SideItem, "badge" | "count" | "children" | "href" | "current">>>;

/**
 * The third level, as the tender executive dashboard's v2 sidebar (components/v2/shell/app-shell.tsx): icons, labels,
 * collapsible to an icon rail (Ctrl+B), sub-items. Drawn only on pages whose sub-tab has entries (lib/nav.ts sideFor);
 * the page then moves right by the sidebar's width (globals.css, body:has(#side-nav)).
 */
export function Sidebar({ plant, query = "", extra = {}, items: own }: { plant: PlantId; query?: string; extra?: SideExtra; items?: SideItem[] }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const collapsed = useCollapsed();
  // Ctrl+B / Cmd+B collapses and expands, as in the tender dashboard.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed(document.documentElement.dataset.sidebar !== "collapsed");
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const items = sideFor(plant, pathname) ?? (own?.length ? own : null);
  if (!items) return null;
  const withExtra = (i: SideItem): SideItem => ({ ...i, ...extra[i.path] });
  // The chosen card version stays chosen across the card pages.
  const href = (i: SideItem) => i.href ?? `${pathOf(plant, i)}${i.path.startsWith("/cards") ? query : ""}`;
  const on = (i: SideItem) => i.current ?? sideActive(plant, pathname, search, i);
  return (
    <aside
      id="side-nav"
      className="fixed bottom-0 left-0 top-[calc(var(--bar,0px)+var(--topbar-h))] z-(--z-rail) flex w-(--sidebar-w) flex-col overflow-hidden border-r bg-rail in-data-[sidebar=collapsed]:w-(--sidebar-rail-w) max-md:w-(--sidebar-rail-w) print:hidden"
    >
      <nav aria-label="Pages" className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <ul className="flex flex-col gap-px">
          {items.map((i) => (
            <Entry key={i.href ?? i.path} item={withExtra(i)} href={href} on={on} collapsed={collapsed} />
          ))}
        </ul>
      </nav>
      <div className="shrink-0 border-t p-2">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
          className="press flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-md text-ink-2 not-disabled:hover:bg-hover"
        >
          {collapsed ? <PanelLeftOpen className="size-4 shrink-0 text-ink-3" aria-hidden /> : <PanelLeftClose className="size-4 shrink-0 text-ink-3" aria-hidden />}
          <span className="truncate in-data-[sidebar=collapsed]:hidden max-md:hidden">Collapse</span>
        </button>
      </div>
    </aside>
  );
}

function Entry({ item, href, on, collapsed, depth = 0 }: { item: SideItem; href: (i: SideItem) => string; on: (i: SideItem) => boolean; collapsed: boolean; depth?: number }) {
  const active = on(item);
  const childOn = !!item.children?.some(on);
  const [open, setOpen] = useState(active || childOn);
  const Icon = item.icon ? ICONS[item.icon] : null;
  const kids = item.children?.length ? item.children : null;
  return (
    <li>
      <div className="flex items-center">
        <Link
          href={href(item)}
          aria-current={active ? "page" : undefined}
          title={item.label}
          aria-label={item.badge ? `${item.label}, ${item.badge} waiting` : item.label}
          className={cn(
            "press flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-md",
            depth > 0 && "h-7 text-sm in-data-[sidebar=collapsed]:hidden max-md:hidden",
            depth === 1 && "pl-9",
            depth > 1 && "pl-12",
            active ? "card bg-surface font-medium text-ink" : "text-ink-2 not-disabled:hover:bg-hover",
          )}
        >
          {Icon && <Icon className={cn("size-4 shrink-0", active || childOn ? "text-accent" : "text-ink-3")} aria-hidden />}
          <span className="truncate in-data-[sidebar=collapsed]:hidden max-md:hidden">{item.label}</span>
          {item.count !== undefined && !item.badge && <span className="num ml-auto text-sm text-ink-3 in-data-[sidebar=collapsed]:hidden max-md:hidden">{item.count.toLocaleString("en-IN")}</span>}
          {!!item.badge && (
            <span className="num ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-bad px-1.5 text-3xs font-semibold text-white in-data-[sidebar=collapsed]:hidden max-md:hidden">
              {item.badge}
            </span>
          )}
        </Link>
        {kids && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} ${item.label} pages`}
            className="press flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-3 hover:bg-hover in-data-[sidebar=collapsed]:hidden max-md:hidden"
          >
            <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} aria-hidden />
          </button>
        )}
      </div>
      {kids && open && !collapsed && (
        // Phones show the rail only (globals.css); sub-items need the full width.
        <ul className="mt-px flex flex-col gap-px">
          {kids.map((c) => (
            <Entry key={c.href ?? c.path} item={c} href={href} on={on} collapsed={collapsed} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
