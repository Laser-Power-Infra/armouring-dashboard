// The app's main tabs (user, 09-Dec-26): the order's stages in working order, each with its sub-tabs. Every page the app
// had before is a sub-tab somewhere; nothing was removed. Paths are under /<plant>. Production carries the plant picker.
import { PLANTS, type PlantId } from "./plants.ts";

export type SubTab = { label: string; path: string; /** Only this page, not the pages under it. */ exact?: boolean };
export type Stage = { key: string; label: string; subs: SubTab[] };

const PRODUCTION_SHARED: SubTab[] = [
  { label: "Cards", path: "/cards" },
  { label: "Club & Run", path: "/club-run" },
  { label: "PPC", path: "/ppc" },
];
const PRODUCTION_FACTORY: SubTab[] = [
  { label: "Material in", path: "/factory/material" },
  { label: "Steel to bobbin", path: "/factory/steel" },
  { label: "Factory home", path: "/factory", exact: true },
];

/** The stages for one plant: Production lists that plant's own extra pages too. */
export const stages = (plant: PlantId): Stage[] => [
  { key: "enquiry", label: "1 Enquiry", subs: [{ label: "Order mails", path: "/factory/mails" }] },
  { key: "quotation", label: "2 Quotation", subs: [{ label: "Cost", path: "/factory/cost" }] },
  {
    key: "contract",
    label: "3 Contract",
    subs: [
      { label: "Orders", path: "/factory/orders" },
      { label: "Ordered items", path: "/factory/items" },
      { label: "Drawings", path: "/factory/drawings" },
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
  { key: "production", label: "5 Production", subs: [...PRODUCTION_SHARED, ...PLANTS[plant].extraTabs, ...PRODUCTION_FACTORY] },
  { key: "nomination", label: "6 Nomination", subs: [{ label: "Cut-section", path: "/factory/samples" }] },
  { key: "inspection", label: "7 Inspection offer", subs: [{ label: "Offers to raise", path: "/factory/offers" }] },
  { key: "dispatch", label: "8 Dispatch instruction", subs: [{ label: "Inspection to DI", path: "/factory/di" }] },
];

/** Pages outside the stages, at the right end of the stage row. */
export const SIDE_TABS: SubTab[] = [{ label: "Connectors", path: "/connectors" }];

const hits = (rest: string, s: SubTab) => (s.exact ? rest === s.path : rest === s.path || rest.startsWith(`${s.path}/`));

/** The stage and sub-tab a path (/<plant>/…) belongs to; the longest matching sub-tab wins. */
export function locate(plant: PlantId, pathname: string): { stage: Stage | null; sub: SubTab | null } {
  const rest = pathname.slice(plant.length + 1) || "/";
  let best: { stage: Stage; sub: SubTab } | null = null;
  for (const stage of stages(plant))
    for (const sub of stage.subs) if (hits(rest, sub) && (!best || sub.path.length > best.sub.path.length)) best = { stage, sub };
  return best ?? { stage: null, sub: null };
}

/** Where a stage tab leads: its first sub-tab. */
export const stageHref = (plant: PlantId, stage: Stage) => `/${plant}${stage.subs[0].path === "/cards" ? "/cards/production" : stage.subs[0].path}`;
export const subHref = (plant: PlantId, sub: SubTab) => `/${plant}${sub.path === "/cards" ? "/cards/production" : sub.path}`;

/** The same page on another plant, or that plant's Club & Run when the page is the first plant's own. */
export function samePageOn(target: PlantId, from: PlantId, pathname: string) {
  const rest = pathname.slice(from.length + 1);
  const { sub } = locate(target, `/${target}${rest}`);
  return sub ? `/${target}${rest}` : `/${target}/club-run`;
}
