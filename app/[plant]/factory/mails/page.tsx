import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Empty } from "@/components/ui/feedback";
import { Panel, Stat } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { int } from "@/lib/format";
import { loadMails, MAIL_STATUS } from "@/lib/mail/data";
import { mailConfig } from "@/lib/mail/gmail";
import { plantOf } from "@/lib/plant-request";
import { tableProps } from "@/components/table/server-table";
import { MailList, ReadNow } from "./_parts";

export const metadata = { title: "Factory · Order mails" };
export const instant = false;
export const maxDuration = 300; // "Read new mails now" runs the same read as the scheduled job

/** Order-copy mails from the order mailbox, each traced back to its production orders. */
export default async function FactoryMailsPage({ params, searchParams }: PageProps<"/[plant]/factory/mails">) {
  await connection();
  const plant = await plantOf(params);
  if (plant !== "kgp")
    return (
      <FactoryShell plant={plant} page="/mails" title="Order mails">
        <Panel id="mails" title="Order mails" glyph="list">
          <Empty>Order mails are read for Kharagpur only. This plant has no order mailbox connected.</Empty>
        </Panel>
      </FactoryShell>
    );
  const [rows, me] = await Promise.all([loadMails(dbFor(plant)), factoryMe()]);
  const mayEdit = !!me?.can("mails");
  const { mailbox } = mailConfig();
  const sp = await searchParams;
  const initialFilters = Object.fromEntries((["match", "status"] as const).flatMap((k) => (typeof sp[k] === "string" ? [[k, [sp[k]]]] : [])));
  const orderCopies = rows.filter((r) => r.status === MAIL_STATUS.read);
  const unmatched = orderCopies.filter((r) => r.match === "Unmatched");
  const weak = orderCopies.filter((r) => r.match.includes("weaker"));

  return (
    <FactoryShell plant={plant} page="/mails" title="Order mails" subtitle={mailbox ? `Order copies read from ${mailbox}, read-only. Each is traced back to its production orders.` : "No order mailbox is set up yet (ORDER_MAILBOX)."}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Order copies read" value={int(orderCopies.length)} />
        <Stat label="Matched to orders" value={int(orderCopies.length - unmatched.length)} />
        <Stat label="Weaker matches (party + size)" value={int(weak.length)} tone={weak.length ? "warning" : undefined} />
        <Stat label="Unmatched" value={int(unmatched.length)} tone={unmatched.length ? "warning" : undefined} />
      </div>
      <Panel id="mails" title="Order mails" subtitle="Matched on contract or PO no. first; on party + cable size only when there is none, marked weaker. New mails are read on the schedule set for the order-mail job." glyph="list">
        <div className="space-y-4">
          {mayEdit && mailbox && <ReadNow />}
          {me && !mayEdit && <p className="text-label text-ink-2">{NO_RIGHT("mails")}</p>}
          <MailList key={JSON.stringify(initialFilters)} table={await tableProps({ name: "factory-mails", machineCode: plant.toUpperCase(), initialFilters })} plant={plant} mayEdit={mayEdit} />
        </div>
      </Panel>
    </FactoryShell>
  );
}
