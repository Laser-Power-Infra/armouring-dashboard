import { Badge } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { hotSetSummary, type CuringRow } from "@/lib/curing/hotset";

/** Sioplas core drums of these orders from the Curing dashboard: curing and the hot set result entered there. The list is the factory-curing table. */
export function CuringPanel({ rows, prodOrders, plant }: { rows: CuringRow[] | null; prodOrders: string[]; plant: string }) {
  if (rows === null) return <p className="text-label text-ink-2">Curing dashboard not connected (CURING_DATABASE_URL), or it could not be read just now.</p>;
  if (!rows.length) return <p className="text-label text-ink-2">No Sioplas core drum of these orders in the Curing dashboard yet.</p>;
  const s = hotSetSummary(rows);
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
      <ServerTable name="factory-curing" machineCode={plant.toUpperCase()} scopeKey={prodOrders.join(",")} />
    </div>
  );
}
