import Link from "next/link";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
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

  return (
    <FactoryShell plant={plant} page="" title="Factory" subtitle={`Orders and stages from SFG, pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST.`}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-3">
        <Stat label="Orders with work left" value={int(open.length)} />
        <Stat label="km left on them" value={km(open.reduce((a, r) => a + r.kmLeft, 0), 1)} unit="km" />
        <Stat label="Open orders with no drawing" value={int(noDrawing.length)} tone={noDrawing.length ? "warning" : undefined} />
      </div>

      <Panel id="by-stage" title="Orders by current stage" subtitle="The first stage with work left. Tap a stage to see its orders." glyph="layers">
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
        <Panel id="order-mails" title="Sales chain" subtitle="Ordered items with their inspection calls, and orders traced back to their order-copy mail." glyph="list">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">
            <Link href={`/${plant}/factory/items`} className="font-medium text-primary hover:underline">
              Ordered items: inspection calls, readiness, PV
            </Link>
            <span>
              <span className="num font-medium">{int(open.filter((r) => r.orderCopy === "Found").length)}</span> of {int(open.length)} open orders have their order copy
            </span>
            <Link href={`${orders}?orderCopy=${encodeURIComponent("Not found")}`} className="font-medium text-primary hover:underline">
              Orders with no order copy
            </Link>
            <Link href={`/${plant}/factory/mails?match=Unmatched`} className="font-medium text-primary hover:underline">
              Unmatched mails
            </Link>
          </div>
        </Panel>
      )}

      {mc && (
        <Panel id="mc" title="MC to production order" subtitle="MC requests from the mailbox and MCs in the ERP, until a production order is raised." glyph="list">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">
            <Link href={`/${plant}/factory/mc?status=Requested`} className={`font-medium hover:underline ${mcOpen.some((r) => r.status === "Requested") ? "text-critical" : "text-primary"}`}>
              {int(mcOpen.filter((r) => r.status === "Requested").length)} waiting for approval
            </Link>
            <Link href={`/${plant}/factory/mc?status=Approved`} className="font-medium text-primary hover:underline">
              {int(mcOpen.filter((r) => r.status === "Approved").length)} approved, no MC yet
            </Link>
            <Link href={`/${plant}/factory/mc?status=${encodeURIComponent("MC issued")}`} className="font-medium text-primary hover:underline">
              {int(mcOpen.filter((r) => r.status === "MC issued").length)} MC issued, no production order
            </Link>
            <Link href={`/${plant}/factory/mc#no-prod-order`} className="font-medium text-primary hover:underline">
              {int(mc.noProdOrder.length)} ERP MCs with no production order
            </Link>
          </div>
        </Panel>
      )}

      {offers && (
        <Panel id="offers" title="Inspection offers to raise today" subtitle={`For inspection by ${offers.inspectionDay}: stock on open MCs plus what is ready by then. Part offers only on contracts of ${rupees(offers.rules.partOfferMinValue)} or more.`} glyph="list">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">
            <Link href={`/${plant}/factory/offers?verdict=${encodeURIComponent("Raise full offer")}`} className="font-medium text-primary hover:underline">
              {int(offerCount("Raise full offer"))} full offer(s)
            </Link>
            <Link href={`/${plant}/factory/offers?verdict=${encodeURIComponent("Raise part offer")}`} className="font-medium text-primary hover:underline">
              {int(offerCount("Raise part offer"))} part offer(s)
            </Link>
            <Link href={`/${plant}/factory/offers?verdict=${encodeURIComponent("Hold: PV better later")}`} className="font-medium text-primary hover:underline">
              {int(offerCount("Hold: PV better later"))} held for a better PV date
            </Link>
            <Link href={`/${plant}/factory/offers?verdict=${encodeURIComponent("Wait: full qty needed")}`} className="font-medium text-primary hover:underline">
              {int(offerCount("Wait: full qty needed"))} under {rupees(offers.rules.partOfferMinValue)} waiting for full qty
            </Link>
          </div>
        </Panel>
      )}

      {di && (
        <Panel id="di" title="Inspection to DI" subtitle="Inspected lots no DI was asked for, and DI requests waiting for finance or marketing approval." glyph="list">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">
            <Link href={`/${plant}/factory/di#not-requested`} className={`font-medium hover:underline ${di.notRequested.length ? "text-critical" : "text-primary"}`}>
              {int(di.notRequested.length)} inspected, DI not requested
            </Link>
            <Link href={`/${plant}/factory/di?status=Requested`} className="font-medium text-primary hover:underline">
              {int(diWaiting.filter((r) => r.status === "Requested").length)} waiting for both approvals
            </Link>
            <Link href={`/${plant}/factory/di#requests`} className="font-medium text-primary hover:underline">
              {int(diWaiting.filter((r) => r.status === "Finance approved" || r.status === "Marketing approved").length)} waiting for one approval
            </Link>
          </div>
        </Panel>
      )}

      <Panel id="samples" title="Cut-section" subtitle="Lots waiting for samples, and lots that failed." glyph="list">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-label">
          <Link href={`/${plant}/factory/samples?status=Sampling`} className="font-medium text-primary hover:underline">
            {int(sampling.length)} lot(s) waiting for samples
          </Link>
          <Link href={`/${plant}/factory/samples?status=Rejected`} className={`font-medium hover:underline ${rejected.length ? "text-critical" : "text-primary"}`}>
            {int(rejected.length)} lot(s) rejected
          </Link>
          <Link href={`/${plant}/factory/samples`} className="text-primary hover:underline">
            Sample a lot
          </Link>
        </div>
      </Panel>

      <Panel id="not-linked" title="Not linked" subtitle="Entries that did not link by themselves. Open one to link it; nothing is guessed." glyph="list">
        {loose.lines.length || loose.bobbins.length || loose.drums.length ? (
          <ul className="space-y-2 text-label">
            {loose.lines.slice(0, 10).map((l) => (
              <li key={`l${l.id}`}>
                <Link href={`/${plant}/factory/material/${l.receipt.id}`} className="font-medium text-primary hover:underline">
                  {l.itemText}
                </Link>{" "}
                <span className="text-ink-2">no ERP item · {l.receipt.party}, {l.receipt.docNo}</span>
              </li>
            ))}
            {loose.lines.length > 10 && (
              <li>
                <Link href={`/${plant}/factory/material?erpItem=${encodeURIComponent("Not linked")}`} className="text-primary hover:underline">
                  All {int(loose.lines.length)} lines with no ERP item
                </Link>
              </li>
            )}
            {loose.bobbins.slice(0, 10).map((b) => (
              <li key={`b${b.id}`}>
                <Link href={`/${plant}/factory/steel/${b.coil.id}`} className="font-medium text-primary hover:underline">
                  Bobbin {b.bobbinNo}
                </Link>{" "}
                <span className="text-ink-2">not in the Bobbin Log yet · coil {b.coil.coilNo}</span>
              </li>
            ))}
            {loose.drums.slice(0, 10).map((d) => (
              <li key={`d${d.id}`}>
                <Link href={`/${plant}/factory/material/${d.receipt.id}`} className="font-medium text-primary hover:underline">
                  Drum {d.drumCode}
                </Link>{" "}
                <span className="text-ink-2">not a drum code Cards 3 and 4 know · {d.receipt.party}, {d.receipt.docNo}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label text-ink-2">Everything entered is linked.</p>
        )}
      </Panel>

      <Panel id="no-drawing" title="Open orders with no drawing" subtitle="Add a drawing once by FG item code or cable and it links itself to these." glyph="list">
        {noDrawing.length ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`${orders}?drawing=${encodeURIComponent("No drawing")}`} className="text-label font-medium text-primary hover:underline">
              See the {int(noDrawing.length)} orders
            </Link>
            <Link href={`/${plant}/factory/drawings`} className="text-label font-medium text-primary hover:underline">
              Add a drawing
            </Link>
          </div>
        ) : (
          <p className="text-label text-ink-2">Every open order has a drawing.</p>
        )}
      </Panel>
    </FactoryShell>
  );
}
