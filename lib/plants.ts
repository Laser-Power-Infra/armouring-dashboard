// The plants this one app serves (MD's guideline of 02-Dec-26). A plant is a setting: every page runs at /<plant>/...
// from the same components. Each plant keeps the same tables in its own Postgres schema, so no query can mix plants
// and Kharagpur's tables are exactly as they were.
// shortcut: kept in code, not a plant_config table; move it to a table when the MD needs to edit a plant in the app.

export type Plant = {
  id: string; // the route segment
  name: string;
  /** demo: every page and PDF says DEMO_LABEL, and no card can be issued. */
  status: "live" | "demo";
  /** Postgres schema of the plant's tables. undefined = the default schema (Kharagpur, as before). */
  schema?: string;
  /**
   * The plant's source sheets and SFG pull are connected: sync and card generation read them. false = nothing to read:
   * its Club & Run is kept in the app alone, and no sync or card generation runs (they would store another plant's data).
   */
  sources: boolean;
  /** Grid (shop-floor app) may be read: never for Kharagpur (standing MD rule), cross-check only elsewhere. */
  grid: boolean;
  /** Tabs only this plant has, after the shared ones. */
  extraTabs: readonly { path: string; label: string }[];
};

export const DEMO_LABEL = "DEMO - ESTIMATE - NOT FOR ISSUE";

export const PLANTS = {
  kgp: { id: "kgp", name: "Kharagpur", status: "live", sources: true, grid: false, extraTabs: [] },
  dhulagori: {
    id: "dhulagori",
    name: "Dhulagori",
    status: "demo",
    schema: "dhulagori",
    sources: false, // user, 02-Dec-26: no sheet to sync; Dhulagori Club & Run is done in the app
    grid: true,
    extraTabs: [
      { path: "/machines", label: "Series & machines" },
      { path: "/capacity", label: "Capacity" },
      { path: "/check", label: "ERP vs Grid" },
      { path: "/strip-wire", label: "Strip-Wire Count" },
      { path: "/ht-plan", label: "HT plan" },
    ],
  },
} as const satisfies Record<string, Plant>;

export type PlantId = keyof typeof PLANTS;
export const isPlant = (s: string): s is PlantId => Object.hasOwn(PLANTS, s);
export const plant = (id: PlantId): Plant => PLANTS[id];

/** Said where a sync or card generation is asked for a plant with no sources. */
export const noSources = (id: PlantId) => `${PLANTS[id].name} has no source sheets or SFG pull connected, so there is nothing to sync and no cards can be generated yet.`;
