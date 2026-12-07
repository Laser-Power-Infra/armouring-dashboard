import { Badge } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { hotSetSummary, statusText, type CuringRow } from "@/lib/curing/hotset";
import { dateTime } from "@/lib/format";

const COLUMNS: SortColumn[] = [
  { key: "drumNo", label: "Core drum", kind: "text" },
  { key: "line", label: "Line", kind: "text", filter: true },
  { key: "orders", label: "Orders", kind: "text" },
  { key: "cycle", label: "Cycle", kind: "number", format: "num" },
  { key: "curing", label: "Curing (IST)", kind: "text" },
  { key: "hours", label: "Hours (actual / planned)", kind: "text" },
  { key: "timeCheck", label: "Time check", kind: "text", filter: true, tones: { "Under-cured": "critical", OK: "good" } },
  { key: "status", label: "Status", kind: "text", filter: true, tones: { "Hot set passed": "good", "Hot set failed": "critical", "Hot set overdue": "critical", "Waiting for hot set": "warning", "In curing": "warning" } },
  { key: "hotSet", label: "Hot set / permanent set %", kind: "text" },
  { key: "testedAt", label: "Tested (IST)", kind: "text" },
];

/** Sioplas core drums of these orders from the Curing dashboard: curing and the hot set result entered there. */
export function CuringPanel({ rows }: { rows: CuringRow[] | null }) {
  if (rows === null) return <p className="text-label text-ink-2">Curing dashboard not connected (CURING_DATABASE_URL), or it could not be read just now.</p>;
  if (!rows.length) return <p className="text-label text-ink-2">No Sioplas core drum of these orders in the Curing dashboard yet.</p>;
  const s = hotSetSummary(rows);
  const tableRows = rows.map((r, i) => ({
    key: `${i}`,
    drumNo: r.drumNo,
    line: r.line ?? "",
    orders: r.prodOrders.join(", "),
    cycle: r.cycleNo,
    curing: r.curingStartAt ? `${dateTime(r.curingStartAt)} → ${r.curingEndAt ? dateTime(r.curingEndAt) : "running"}` : "–",
    hours: r.actualHrs !== null || r.plannedHrs !== null ? `${r.actualHrs ?? "–"} / ${r.plannedHrs ?? "–"}` : "–",
    timeCheck: r.timeCheck === "UNDER_CURED" ? "Under-cured" : r.timeCheck === "NO_RECIPE" ? "No recipe" : r.timeCheck === "OK" ? "OK" : "–",
    status: statusText(r),
    hotSet: r.hotSetPct !== null || r.permanentSetPct !== null ? `${r.hotSetPct ?? "–"} / ${r.permanentSetPct ?? "–"}` : "–",
    testedAt: r.testedAt ? dateTime(r.testedAt) : "–",
  }));
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-label">
        <span className="num">{s.drums} drum(s):</span>
        <Badge tone="good">{s.passed} passed</Badge>
        <Badge tone={s.failed ? "critical" : "neutral"}>{s.failed} failed</Badge>
        <Badge tone={s.waiting ? "warning" : "neutral"}>{s.waiting} waiting</Badge>
        {s.underCured > 0 && <Badge tone="critical">{s.underCured} under-cured</Badge>}
        <span className="text-caption text-ink-2">Pass / Fail as entered in the Curing dashboard.</span>
      </p>
      <SortTable label="curing drums" columns={COLUMNS} rows={tableRows} rowKey="key" defaultSort={{ key: "curing", dir: "desc" }} empty="No drums." />
    </div>
  );
}
