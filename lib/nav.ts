// The app's navigation (user, 09/10-Dec-26). Level 1: the order's 8 stages; level 2: each stage's sub-tabs (both in the
// blue top bar); level 3: the sidebar, shown only on sub-tabs that have pages of their own (tender v2 sidebar: icons,
// labels, collapsible, sub-items). Every page the app had is reachable; nothing was removed. Paths are under /<plant>
// unless `abs` (Business Flow and admin pages are company-wide). Production carries the plant picker.
import { PLANTS, type PlantId } from "./plants.ts";
import { tenderSide } from "./tender/pages.ts";

/** Icon names the sidebar knows (components/dash/sidebar.tsx maps them to lucide icons). */
export type IconName =
  | "factory" | "users" | "cylinder" | "wrench" | "book" | "calendar" | "inbox" | "layers" | "home" | "trophy"
  | "timer" | "user-check" | "file-text" | "mail" | "file-signature" | "message" | "help" | "user-cog" | "card" | "history";

/**
 * A sidebar entry. `path` as SubTab's; with `query` it is active only with those search params. `href` replaces the
 * link built from path (e.g. to carry ?issue=). `children` are its sub-items.
 */
export type SideItem = {
  label: string;
  path: string;
  icon?: IconName;
  abs?: boolean;
  exact?: boolean;
  query?: Record<string, string>;
  href?: string;
  /** Waiting items, shown in red. */
  badge?: number;
  /** How many rows the entry holds, shown muted (a view's size). */
  count?: number;
  /** Set by the page when it knows (e.g. which card is shown); otherwise worked out from the URL. */
  current?: boolean;
  children?: SideItem[];
};
export type SubTab = { label: string; path: string; /** Only this page, not the pages under it. */ exact?: boolean; abs?: boolean; side?: SideItem[] };
export type Stage = { key: string; label: string; subs: SubTab[] };

const CARDS_SIDE: SideItem[] = [
  { label: "Production", path: "/cards/production", icon: "factory" },
  { label: "Labour", path: "/cards/labour", icon: "users" },
  { label: "Drum requirement", path: "/cards/drum-requirement", icon: "cylinder" },
  { label: "Drum assembly", path: "/cards/drum-assembly", icon: "wrench" },
  { label: "Card 1 rules", path: "/cards/rules", icon: "book" },
];
const CLUB_SIDE: SideItem[] = [
  { label: "Plan", path: "/club-run", icon: "calendar", exact: true },
  { label: "New orders", path: "/club-run/inbox", icon: "inbox" },
  { label: "Lots & orders", path: "/club-run/lots", icon: "layers" },
  { label: "Rules", path: "/club-run/rules", icon: "book" },
];
const FLOW_SIDE: SideItem[] = [
  { label: "Flow home", path: "/flow", icon: "home", abs: true, exact: true },
  { label: "Profit by order", path: "/flow/profit", icon: "trophy", abs: true },
  { label: "Response time", path: "/flow/response", icon: "timer", abs: true },
  { label: "Who holds what", path: "/flow/accountability", icon: "user-check", abs: true },
  { label: "Enquiries", path: "/flow/enquiries", icon: "mail", abs: true },
  { label: "Quotations", path: "/flow/quotations", icon: "file-signature", abs: true },
  { label: "Contracts", path: "/flow/contracts", icon: "card", abs: true },
];
/** Admin pages (signed-in admins only, proxy.ts): no stage, just the sidebar. */
const ADMIN_SIDE: SideItem[] = [
  { label: "Feedback", path: "/admin/feedback", icon: "message", abs: true },
  { label: "Unanswered questions", path: "/admin/assistant", icon: "help", abs: true },
  { label: "Users", path: "/admin/users", icon: "user-cog", abs: true },
  { label: "Usage log", path: "/admin/usage", icon: "history", abs: true },
];

const flow = (label: string, path: string): SubTab => ({ label, path, abs: true, side: FLOW_SIDE });

/** The stages for one plant: Production lists that plant's own extra pages too. */
export const stages = (plant: PlantId): Stage[] => [
  { key: "enquiry", label: "1 Enquiry", subs: [{ label: "Enquiry desk", path: "/enquiry", abs: true, side: tenderSide("enquiry") }, flow("Enquiries", "/flow/enquiries"), { label: "Order mails", path: "/factory/mails" }] },
  { key: "quotation", label: "2 Quotation", subs: [{ label: "Quotation desk", path: "/quotation", abs: true, side: tenderSide("quotation") }, flow("Quotations", "/flow/quotations"), { label: "Cost", path: "/factory/cost" }] },
  {
    key: "contract",
    label: "3 Contract",
    subs: [
      flow("Contracts", "/flow/contracts"),
      { label: "Orders", path: "/factory/orders" },
      { label: "Ordered items", path: "/factory/items" },
      { label: "Drawings", path: "/factory/drawings" },
      flow("Business Flow", "/flow"),
    ],
  },
  {
    key: "mc",
    label: "4 MC",
    subs: [
      { label: "MC to production order", path: "/factory/mc" },
      { label: "BOM checks", path: "/factory/bom" },
    ],
  },
  {
    key: "production",
    label: "5 Production",
    subs: [
      { label: "Cards", path: "/cards", side: CARDS_SIDE },
      { label: "Club & Run", path: "/club-run", side: CLUB_SIDE },
      { label: "PPC", path: "/ppc" },
      ...PLANTS[plant].extraTabs,
      { label: "Material in", path: "/factory/material" },
      { label: "Steel to bobbin", path: "/factory/steel" },
      { label: "Factory home", path: "/factory", exact: true },
    ],
  },
  { key: "nomination", label: "6 Nomination", subs: [{ label: "Cut-section", path: "/factory/samples" }] },
  { key: "inspection", label: "7 Inspection offer", subs: [{ label: "Offers to raise", path: "/factory/offers" }] },
  { key: "dispatch", label: "8 Dispatch instruction", subs: [{ label: "Inspection to DI", path: "/factory/di" }] },
];

/** Pages outside the stages, at the right end of the stage row. */
export const SIDE_TABS: SubTab[] = [{ label: "Connectors", path: "/connectors" }];

type Place = { path: string; abs?: boolean; exact?: boolean };
const under = (at: string, path: string, exact?: boolean) => (exact ? at === path : at === path || at.startsWith(`${path}/`));
/** Where a tab or sidebar entry points. Cards opens on the production card. */
export const pathOf = (plant: PlantId, t: { path: string; abs?: boolean }) => (t.abs ? t.path : `/${plant}${t.path === "/cards" ? "/cards/production" : t.path}`);
const matches = (plant: PlantId, pathname: string, t: Place) =>
  t.abs ? under(pathname, t.path, t.exact) : (pathname === `/${plant}` || pathname.startsWith(`/${plant}/`)) && under(pathname.slice(plant.length + 1) || "/", t.path, t.exact);

/** The stage and sub-tab a path belongs to; the longest matching sub-tab wins. */
export function locate(plant: PlantId, pathname: string): { stage: Stage | null; sub: SubTab | null } {
  let best: { stage: Stage; sub: SubTab } | null = null;
  for (const stage of stages(plant))
    for (const sub of stage.subs) if (matches(plant, pathname, sub) && (!best || sub.path.length > best.sub.path.length)) best = { stage, sub };
  return best ?? { stage: null, sub: null };
}

/** The sidebar entries for a path, or null when its page has none (then no sidebar is drawn). */
export function sideFor(plant: PlantId, pathname: string): SideItem[] | null {
  if (pathname.startsWith("/admin")) return ADMIN_SIDE;
  return locate(plant, pathname).sub?.side ?? null;
}

/** Is a sidebar entry the page shown? Entries with `query` need those params too; the longest path wins among siblings. */
export const sideActive = (plant: PlantId, pathname: string, search: URLSearchParams, i: SideItem) =>
  matches(plant, pathname, i) && Object.entries(i.query ?? {}).every(([k, v]) => search.get(k) === v);

/** Where a stage tab leads: its first sub-tab. */
export const stageHref = (plant: PlantId, stage: Stage) => pathOf(plant, stage.subs[0]);
export const subHref = pathOf;

/** The same page on another plant, or that plant's Club & Run when the page is the first plant's own. */
export function samePageOn(target: PlantId, from: PlantId, pathname: string) {
  const rest = pathname.slice(from.length + 1);
  const { sub } = locate(target, `/${target}${rest}`);
  return sub && !sub.abs ? `/${target}${rest}` : `/${target}/club-run`;
}
