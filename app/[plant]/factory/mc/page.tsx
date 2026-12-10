import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dateTime, int } from "@/lib/format";
import { loadMcGap } from "@/lib/mail/mc-data";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · MC to production order" };
export const instant = false;

/** The gap between MC and production order: MC requests from the mailbox, and ERP MCs with no production order yet. */
export default async function McPage({ params, searchParams }: PageProps<"/[plant]/factory/mc">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const { requests, noProdOrder, mailsRead, lastMailAt } = await loadMcGap(dbFor(plant));
  const open = requests.filter((r) => r.status !== "Production order raised");
  const initialFilters = typeof sp.status === "string" ? { status: [sp.status] } : undefined;
  return (
    <FactoryShell plant={plant} page="/mc" title="MC to production order" subtitle={`MC requests read from the order mailbox (${int(mailsRead)} MC mails, newest ${lastMailAt ? dateTime(lastMailAt) : "–"} IST), followed through the ERP to the production order.`}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Waiting for approval" value={int(open.filter((r) => r.status === "Requested").length)} tone={open.some((r) => r.status === "Requested") ? "critical" : undefined} />
        <Stat label="Approved, no MC yet" value={int(open.filter((r) => r.status === "Approved").length)} tone={open.some((r) => r.status === "Approved") ? "warning" : undefined} />
        <Stat label="MC issued, no production order (mails)" value={int(open.filter((r) => r.status === "MC issued").length)} tone={open.some((r) => r.status === "MC issued") ? "warning" : undefined} />
        <Stat label="ERP MCs with no production order" value={int(noProdOrder.length)} tone={noProdOrder.length ? "warning" : undefined} />
      </div>
      <Panel id="requests" title="MC requests" subtitle="One row per mail thread that names a contract: Requested → Approved → MC issued → Production order raised. The mail's kind is read from its words; check it in the mailbox." glyph="list">
        <ServerTable name="factory-mc-requests" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
      <Panel id="no-prod-order" title="MCs with no production order" subtitle="Open MCs in the ERP with no production order raised against them yet." glyph="list">
        <ServerTable name="factory-mc-no-prod-order" machineCode={plant.toUpperCase()} />
      </Panel>
    </FactoryShell>
  );
}
