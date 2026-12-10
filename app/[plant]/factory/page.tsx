import Link from "next/link";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { LinkTable } from "@/components/factory/link-table";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { loadOrders } from "@/lib/factory/data";
import { notLinked } from "@/lib/factory/entry-data";
import { loadStageLots } from "@/lib/factory/sampling-data";
import { loadDiGap, loadMcGap } from "@/lib/mail/mc-data";
import { loadOfferPlan } from "@/lib/sales/data";
import { rupees } from "@/lib/sales/offer-plan";
import { FACTORY_STAGES } from "@/lib/factory/stages";
import { dateTime, int, km } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory" };
export const instant = false;

const OTHER = ["All stages done", "No SFG lines"];

/** Factory home: where the orders stand, and what needs a hand. Each figure opens the list behind it. */
export default async function FactoryHomePage({ params }: PageProps<"/[plant]/factory">) {
  await connection();
  const plant = await plantOf(params);
  const [{ rows, pulledAt }, loose, stageLots, mc, di, offers] = await Promise.all([
    loadOrders(dbFor(plant)),
    notLinked(dbFor(plant)),
    loadStageLots(dbFor(plant)),
    plant === "kgp" ? loadMcGap(dbFor(plant)) : null,
    plant === "kgp" ? loadDiGap(dbFor(plant)) : null,
    plant === "kgp" ? loadOfferPlan(dbFor(plant)) : null,
  ]);
  const offerCount = (v: string) => offers?.contracts.filter((c) => c.verdict === v).length ?? 0;
  const diWaiting = di?.requests.filter((r) => r.status !== "DI entered") ?? [];
  const mcOpen = mc?.requests.filter((r) => r.status !== "Production order raised") ?? [];
  const sampling = stageLots.filter((l) => l.status === "Sampling");
  const rejected = stageLots.filter((l) => l.status === "Rejected");
  const open = rows.filter((r) => !OTHER.includes(r.stage));
  const noDrawing = open.filter((r) => r.drawing === "No drawing");
  const byStage = [...FACTORY_STAGES.filter((f) => f.sfg).map((f) => f.label), ...OTHER].map((stage) => ({
    stage,
    orders: rows.filter((r) => r.stage === stage),
  }));
  const orders = `/${plant}/factory/orders`;

  const noCopy = open.filter((r) => r.orderCopy === "Not found").length;
  const mcN = (st: string) => mcOpen.filter((r) => r.status === st).length;
  const diApproval1 = diWaiting.filter((r) => r.status === "Finance approved" || r.status === "Marketing approved").length;
  const partMin = offers ? rupees(offers.rules.partOfferMinValue) : "";

  return (
    <FactoryShell plant={plant} page="" title="Factory" updated={pulledAt ? dateTime(pulledAt) : "–"} subtitle="Where the orders stand and what needs a hand. Orders and stages come from SFG; each count opens the list behind it.">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3">
        <Stat label="Orders with work left" value={int(open.length)} />
        <Stat label="km left on them" value={km(open.reduce((a, r) => a + r.kmLeft, 0), 1)} unit="km" />
        <Stat label="Open orders with no drawing" value={int(noDrawing.length)} tone={noDrawing.length ? "warning" : undefined} />
      </div>

      <Panel id="by-stage" title="Orders by current stage" subtitle="The first stage with work left. Tap a stage to see its orders.">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {byStage.map(({ stage, orders: os }) => (
            <li key={stage}>
              <Link href={`${orders}?stage=${encodeURIComponent(stage)}`} className="flex h-full items-center justify-between gap-3 rounded-control border border-line-2 px-4 py-3 hover:border-ink-3 hover:bg-ground">
                <span className="text-label font-medium text-ink">{stage}</span>
                <span className="num text-right">
                  <span className="block text-title">{int(os.length)}</span>
                  <span className="block text-caption text-ink-2">{km(os.reduce((a, r) => a + r.kmLeft, 0), 1)} km left</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {plant === "kgp" && (
        <Panel id="order-mails" title="Sales chain" subtitle="Ordered items with their inspection calls, and orders traced back to their order-copy mail.">
          <Counts>
            <Count n={noCopy} href={`${orders}?orderCopy=${encodeURIComponent("Not found")}`}>{`of ${int(open.length)} open orders with no order copy`}</Count>
            <Link href={`/${plant}/factory/mails?match=Unmatched`} className={LINK}>
              Unmatched mails
            </Link>
            <Link href={`/${plant}/factory/items`} className={LINK}>
              Ordered items
            </Link>
          </Counts>
        </Panel>
      )}

      {mc && (
        <Panel id="mc" title="MC to production order" subtitle="MC requests from the mailbox and MCs in the ERP, until a production order is raised.">
          <Counts>
            <Count n={mcN("Requested")} href={`/${plant}/factory/mc?status=Requested`} tone="critical">waiting for approval</Count>
            <Count n={mcN("Approved")} href={`/${plant}/factory/mc?status=Approved`}>approved, no MC yet</Count>
            <Count n={mcN("MC issued")} href={`/${plant}/factory/mc?status=${encodeURIComponent("MC issued")}`}>MC issued, no production order</Count>
            <Count n={mc.noProdOrder.length} href={`/${plant}/factory/mc#no-prod-order`}>ERP MCs with no production order</Count>
          </Counts>
        </Panel>
      )}

      {offers && (
        <Panel id="offers" title="Inspection offers to raise today" subtitle={`For inspection by ${offers.inspectionDay}: stock on open MCs plus what is ready by then. Part offers only on contracts of ${partMin} or more.`}>
          <Counts>
            {(["Raise full offer", "Raise part offer", "Hold: PV better later", "Wait: full qty needed"] as const).map((v) => (
              <Count key={v} n={offerCount(v)} href={`/${plant}/factory/offers?verdict=${encodeURIComponent(v)}`}>
                {{ "Raise full offer": "full offer(s)", "Raise part offer": "part offer(s)", "Hold: PV better later": "held for a better PV date", "Wait: full qty needed": `under ${partMin} waiting for full qty` }[v]}
              </Count>
            ))}
          </Counts>
        </Panel>
      )}

      {di && (
        <Panel id="di" title="Inspection to DI" subtitle="Inspected lots no DI was asked for, and DI requests waiting for finance or marketing approval.">
          <Counts>
            <Count n={di.notRequested.length} href={`/${plant}/factory/di#not-requested`} tone="critical">inspected, DI not requested</Count>
            <Count n={diWaiting.filter((r) => r.status === "Requested").length} href={`/${plant}/factory/di?status=Requested`}>waiting for both approvals</Count>
            <Count n={diApproval1} href={`/${plant}/factory/di#requests`}>waiting for one approval</Count>
          </Counts>
        </Panel>
      )}

      <Panel id="samples" title="Cut-section" subtitle="Lots waiting for samples, and lots that failed.">
        <Counts>
          <Count n={sampling.length} href={`/${plant}/factory/samples?status=Sampling`}>lot(s) waiting for samples</Count>
          <Count n={rejected.length} href={`/${plant}/factory/samples?status=Rejected`} tone="critical">lot(s) rejected</Count>
          <Link href={`/${plant}/factory/samples`} className={LINK}>
            Sample a lot
          </Link>
        </Counts>
      </Panel>

      <Panel id="not-linked" title="Not linked" subtitle="Entries that did not link by themselves. Open one to link it; nothing is guessed.">
        {loose.lines.length || loose.bobbins.length || loose.drums.length ? (
          <LinkTable {...await tableProps({ name: "factory-not-linked", machineCode: plant.toUpperCase() })} links={{ entry: "path" }} />
        ) : (
          <p className="text-label text-ink-2">Everything entered is linked.</p>
        )}
      </Panel>

      <Panel id="no-drawing" title="Open orders with no drawing" subtitle="Add a drawing once by FG item code or cable and it links itself to these.">
        <Counts>
          <Count n={noDrawing.length} href={`${orders}?drawing=${encodeURIComponent("No drawing")}`}>orders with no drawing</Count>
          <Link href={`/${plant}/factory/drawings`} className={LINK}>
            Add a drawing
          </Link>
        </Counts>
      </Panel>
    </FactoryShell>
  );
}

const LINK = "font-medium text-primary hover:underline";
const ALERT = "font-medium text-critical hover:underline";

function Counts({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">{children}</div>;
}

/** A count that opens its list; zero is said in muted text, not offered as a link. */
function Count({ n, href, tone, children }: { n: number; href: string; tone?: "critical"; children: ReactNode }) {
  if (!n)
    return (
      <span className="text-ink-3">
        <span className="num">0</span> {children}
      </span>
    );
  return (
    <Link href={href} className={tone ? ALERT : LINK}>
      <span className="num">{int(n)}</span> {children}
    </Link>
  );
}
