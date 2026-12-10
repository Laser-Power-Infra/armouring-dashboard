import { Dash } from "@/components/table/ui";
import { shortDay } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";

export const NOT_COVERED = "Not covered by plan";

/** A day cell whose blank has a meaning ("Not covered by plan"), instead of the table's dash. */
export function dayOr(key: string, blank: string | ((r: Row) => string | null)) {
  return function DayCell(r: Row) {
    const v = r[key];
    if (v) return shortDay(String(v));
    const word = typeof blank === "string" ? blank : blank(r);
    return word ? <span className="text-ink-2">{word}</span> : <Dash />;
  };
}
