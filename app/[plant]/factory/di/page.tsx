import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { loadDiGap } from "@/lib/mail/mc-data";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Inspection to DI" };
export const instant = false;

/** The gap between inspection and DI: inspected lots no DI was asked for, and DI requests waiting for finance or marketing approval. */
export default async function DiPage({ params, searchParams }: PageProps<"/[plant]/factory/di">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const { requests, notRequested, mailsRead, lastMailAt } = await loadDiGap(dbFor(plant));
  const waiting = requests.filter((r) => r.status !== "DI entered");
  const initialFilters = typeof sp.status === "string" ? { status: [sp.status] } : undefined;
  return (
    <FactoryShell plant={plant} page="/di" title="Inspection to DI" updated={lastMailAt ? dateTime(lastMailAt) : "–"} subtitle={`DI requests read from the order mailbox (${int(mailsRead)} DI mails; the time above is the newest). A DI needs finance and marketing approval before it is entered.`}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Inspected, DI not requested" value={int(notRequested.length)} tone={notRequested.length ? "critical" : undefined} />
        <Stat label="Waiting for both approvals" value={int(waiting.filter((r) => r.status === "Requested").length)} tone={waiting.some((r) => r.status === "Requested") ? "warning" : undefined} />
        <Stat label="Waiting for one approval" value={int(waiting.filter((r) => r.status === "Finance approved" || r.status === "Marketing approved").length)} />
        <Stat label="Approved, DI not entered" value={int(waiting.filter((r) => r.status === "Approved").length)} />
      </div>
      <Panel id="not-requested" title="Inspected, DI not requested" subtitle="Inspections with DI pending in the ERP and no DI mail naming their inspection, offer, MC or contract.">
        <ServerTable name="factory-di-not-requested" machineCode={plant.toUpperCase()} />
      </Panel>
      <Panel id="requests" title="DI requests" subtitle="One row per mail thread: Requested, then finance and marketing approval, then DI entered (the ERP shows no DI pending on its inspections).">
        <ServerTable name="factory-di-requests" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
    </FactoryShell>
  );
}
