// Phase 2: the three photo entry points. Kept apart from the reader so pages and checks need no AI code.
export const POINTS = ["material_external", "material_inhouse", "steel_bobbin"] as const;
export type Point = (typeof POINTS)[number];
export const isPoint = (s: string): s is Point => (POINTS as readonly string[]).includes(s);
export const POINT_LABEL: Record<Point, string> = { material_external: "Material in – external", material_inhouse: "Material in – in-house", steel_bobbin: "Steel coil to bobbin" };
