// Values both the server and the browser need. No imports: the browser bundle must not pull in the query layer.

export const PAGE_SIZES = [5, 10, 25, 50, 100, 500] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/** Filter value for "no value" (NULL or empty); the table labels it "(blank)". */
export const BLANK = "";

/** Filter choices sent per request; "Show more" asks for the next lot. */
export const FACET_PAGE = 50;

/** One table row as it crosses to the browser. */
export type Row = Record<string, string | number | boolean | null>;
export type FacetOption = { value: string; count: number };

/** Badge tones a status column may use (as components/ui/sort-table.tsx), plus accent. */
export type Tone = "critical" | "warning" | "good" | "neutral" | "accent";
