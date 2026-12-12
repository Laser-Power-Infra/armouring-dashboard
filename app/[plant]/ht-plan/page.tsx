import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { plantWithTab } from "@/lib/plant-request";
import { Shell } from "@/components/dhulagori/shell";
import { Panel } from "@/components/dhulagori/ui";
import { ServerTable } from "@/components/table/server-table";
import { Button } from "@/components/ui/button";
import type { SideItem } from "@/lib/nav";
import { loadHtPlan } from "@/lib/dhulagori/ht-load";
import { ONGOING_LOT } from "@/lib/dhulagori/ht-plan";
import { HOLD_TEXT, HT_RULES, HT_RULESET } from "@/lib/dhulagori/ht-rules";
import { setHtAllLots } from "./actions";

// Poly Park (Dhulagarh) HT cable plan, conductor to outer sheath, by the MD's rules of 12-Dec-26 (section J). Read only:
// lots and their approval stay the MD's (A5); nothing here changes a lot or an order.
export const metadata = { title: "HT plan" };
export const instant = false;

const VIEWS = [
  { key: "plan", label: "Plan" },
  { key: "held", label: "To confirm" },
  { key: "routes", label: "Machine per order" },
  { key: "rules", label: "Rules (MD 12-Dec-26)" },
] as const;
type View = (typeof VIEWS)[number]["key"];
const DG = "DHULAGORI";

export default async function HtPlanPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ view?: string | string[] }> }) {
  await connection();
  const [plant, sp, session, d] = await Promise.all([plantWithTab(params, "/ht-plan"), searchParams, auth(), loadHtPlan()]);
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "plan";
  const p = d.plan;
  const count: Partial<Record<View, number>> = { plan: p?.rows.length, held: p ? p.held.length + p.notPlanned.length : undefined, routes: p?.orders.length };
  const views: SideItem[] = VIEWS.map((v) => ({ label: v.label, path: "/ht-plan", href: `/${plant}/ht-plan${v.key === "plan" ? "" : `?view=${v.key}`}`, current: v.key === view, count: count[v.key] }));
  const admin = session?.user?.role === "admin";
  const under = p?.orders.filter((o) => o.lotNo === ONGOING_LOT).length ?? 0;
  const realLots = p?.lots.filter((l) => l !== ONGOING_LOT).length ?? 0;
  const lotsText = d.allLots ? `every lot (the MD said to include lots not approved): ${d.lots.total}` : `lots ticked "Approved by MD" only (A5): ${d.lots.approved} of ${d.lots.total}`;

  return (
    <Shell
      plant={plant}
      active="/ht-plan"
      title="HT plan – conductor to outer sheath"
      views={views}
      updated={d.pulledAt ? `SFG ${d.pulledAt}` : undefined}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {p && p.rows.length > 0 && (
            <Link href={`/${plant}/ht-plan/card`} target="_blank">
              <Button type="button">Print card</Button>
            </Link>
          )}
          {admin && (
            <form action={setHtAllLots} className="flex items-center gap-2">
              <input type="hidden" name="on" value={d.allLots ? "false" : "true"} />
              <input name="reason" required maxLength={300} placeholder="Reason (MD said …)" className="h-8 rounded-control border border-line-2 px-2 text-body" />
              <Button type="submit">{d.allLots ? "Approved lots only" : "Include lots not approved"}</Button>
            </form>
          )}
        </div>
      }
      subtitle={
        <div className="space-y-2">
          <p>{HT_RULESET}. Poly Park HT power cable orders, planned day by day from conductor to outer sheath on the MD&apos;s rule rates. A machine or rate the rules do not give is never guessed: the stage is not planned and is listed under To confirm.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Stage balances and BOM: the SFG dashboard, read fresh by the Poly Park sync{d.pulledAt ? ` (data of ${d.pulledAt})` : " (not read yet)"}. Never Grid.</li>
            <li>Under production first (Puja, 12-Dec-26): orders approved in ERP, already started at some stage and not finished – {under} orders – run ahead of the lots, the furthest stage first so they finish, then by production order. Their remaining stages flow on to outer sheath.</li>
            <li>
              Then the lots: {lotsText}, in lot order; the armour size campaign first on the armouring machines (I2).{" "}
              {d.source.kind === "sheet"
                ? `Lots: the Club & Run working sheet (A5), read ${d.source.readAt?.slice(0, 16).replace("T", " ")} UTC.`
                : "Lots: the app's Club & Run, until the Club & Run working sheet (A5) has been read."}
              {d.source.error && ` Last sheet read failed (${d.source.lastTry?.slice(0, 16).replace("T", " ")} UTC): ${d.source.error} – share the sheet read-only with the app's Google service account.`}
              {d.source.skipped.length > 0 && ` ${d.source.skipped.length} sheet rows not taken: ${d.source.skipped.slice(0, 3).join("; ")}${d.source.skipped.length > 3 ? " …" : ""}.`}
            </li>
            <li>Core made at Kharagpur (HOD Mukesh Sharma / Kamalesh Sharma up to core): conductor and insulation not planned here; the plan starts at taping and the core is taken as available (E2, J4).</li>
            <li>CCV Line, Sioplass-01, Sioplass Line 2 run long runs by run group with a ½ day change (E5). Wire / strip count: the Strip-Wire Count tab (B5).</li>
            <li>
              Kharagpur core at Poly Park: ERP STOCK TRANSFER, Kharagpur → Poly Park challans per core item
              {d.transfers.readAt ? ` (read ${d.transfers.readAt.slice(0, 16).replace("T", " ")} UTC)` : " (not read yet: Kharagpur core is taken as available, J4)"}
              {d.transfers.error && ` – last read failed: ${d.transfers.error}`}. Core at Poly Park feeds taping from the first plan day; the rest from the second.
            </li>
            <li>Curing (Puja, 12-Dec-26): Sioplass-01 / Sioplass Line 2 core goes to taping after 1 day of curing. Kharagpur core goes by transfer challan once cured and a truck load is ready, delivered the same day; the recipe hours and drums per truck are still to come, so Kharagpur-line core feeds taping the next day meanwhile.</li>
            <li>Every calendar day is a working day, as on the Kharagpur cards.</li>
          </ul>
        </div>
      }
    >
      {!p && view !== "rules" && (
        <Panel title="Not planned yet">
          <p className="text-body">The Poly Park sync has not stored the HT input yet. Run it on the office LAN: npm run sync:polypark.</p>
        </Panel>
      )}
      {p && realLots === 0 && under === 0 && view !== "rules" && (
        <Panel title="No lot to plan">
          <p className="text-body">{d.allLots ? "Club & Run has no Poly Park lot with orders yet." : `No lot is ticked "Approved by MD" (column K, A5) – ${d.lots.total} lots. Only the MD ticks a lot; the plan follows.`}</p>
        </Panel>
      )}
      {p && view === "plan" && (
        <Panel title={`Plan · ${under} under production · ${realLots} lots · from ${p.d0}`} subtitle="Plan on a machine = km / rule rate per day. % of day = the share of the machine's day the line takes. Feed from = where the job's input comes from (J5).">
          <ServerTable name="dg-ht-plan" machineCode={DG} />
        </Panel>
      )}
      {p && view === "held" && (
        <Panel title="To confirm" subtitle="Quantities not planned and why. K = the MD's open points of 12-Dec-26; Q = a value the rules or SFG do not give. Planned once the MD decides.">
          <ServerTable name="dg-ht-held" machineCode={DG} />
        </Panel>
      )}
      {p && view === "routes" && (
        <Panel title="Machine and rule rate per order and stage" subtitle="First choice first; the next only when the earlier one is full (J1).">
          <ServerTable name="dg-ht-routes" machineCode={DG} />
        </Panel>
      )}
      {view === "rules" && (
        <>
          <Panel title={`${HT_RULES.ruleset} · version ${HT_RULES.version}`} subtitle={`${HT_RULES.note} Source: ${HT_RULES.approvedBy}, ${HT_RULES.date} (${HT_RULES.source}).`}>
            <div className="grid gap-6 text-body lg:grid-cols-2">
              {Object.entries(HT_RULES.text).map(([k, sec]) => (
                <section key={k}>
                  <h3 className="text-label font-medium">
                    {k}. {sec.title}
                  </h3>
                  <ul className="mt-1 space-y-1">
                    {sec.rules.map(([code, t]) => (
                      <li key={code}>
                        <span className="num font-medium">{code}</span> {t}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <section>
                <h3 className="text-label font-medium">K. To confirm with the MD – not built in as final logic</h3>
                <ul className="mt-1 space-y-1">
                  {HT_RULES.toConfirm.map(([code, t]) => (
                    <li key={code}>
                      <span className="num font-medium">{code}</span> {t}
                    </li>
                  ))}
                </ul>
                <h3 className="mt-4 text-label font-medium">Q. Shown when the rules or SFG do not give a value</h3>
                <ul className="mt-1 space-y-1">
                  {Object.entries(HOLD_TEXT)
                    .filter(([c]) => c.startsWith("Q"))
                    .map(([code, t]) => (
                      <li key={code}>
                        <span className="num font-medium">{code}</span> {t}
                      </li>
                    ))}
                </ul>
              </section>
            </div>
          </Panel>
          <Panel title="Machine and order of choice (C, E3, F3, G2, H3, H4)">
            <ServerTable name="dg-ht-choices" machineCode={DG} />
          </Panel>
          <Panel title="Daily rate (D, E4, F3, G4, H3, H4, I1)">
            <ServerTable name="dg-ht-rates" machineCode={DG} />
          </Panel>
        </>
      )}
    </Shell>
  );
}
