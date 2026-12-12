import { Fragment } from "react";
import { after, connection } from "next/server";
import { auth } from "@/auth";
import { dbFor } from "@/lib/db";
import { clubData } from "@/lib/cached";
import { dateTime, shortDay } from "@/lib/format";
import { BOTTLENECK, MACHINE_ORDER } from "@/lib/cards/machines";
import { addDays, setupGain, stageOfJob, type LotState, type LotView, type PlanIn } from "@/lib/club/insight";
import { deliveryRows, ON_TIME } from "@/lib/tables/defs-misc";
import { tableProps } from "@/components/table/server-table";
import { DeliveryTable } from "./_delivery-table";
import { storeEtas } from "@/lib/club/load";
import { ClubRunHeader } from "./_header";
import { ActionButton, CsvButton, PrintButton } from "./_controls";
import { moveLot } from "./actions";
import { Panel, Stat } from "@/components/ui/panel";
import { Empty } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { plantOf } from "@/lib/plant-request";

// Club & Run plan view (plan of 23-Nov, Part 3): which lot runs, which is next, when each order is ready.
export const metadata = { title: "Club & Run – Plan" };
export const instant = false;

const STATE: Record<LotState, { label: string; card: string; dot: string }> = {
  RUNNING: { label: "Running", card: "border-good bg-good-bg", dot: "bg-good" },
  NEXT: { label: "Next", card: "border-primary bg-primary-tint", dot: "bg-primary" },
  QUEUED: { label: "Queued", card: "border-line-2 bg-surface", dot: "bg-ink-3" },
  WAITING: { label: "Waiting", card: "border-warning bg-warning-bg", dot: "bg-warning" },
  DONE: { label: "Done", card: "border-line-2 bg-ground", dot: "bg-good" },
  DRAFT: { label: "Draft – MD approval due", card: "border-dashed border-line bg-surface", dot: "bg-secondary" },
};
// Categorical hues in fixed order (validated default palette, light surface); lots past the eighth fold into grey.
const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
const OTHER = "#9a9a9e";

const d = (s: string | null) => (s ? shortDay(s) : "–");
type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ClubRunPlanPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Search }) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [sp, session, data] = await Promise.all([searchParams, auth(), clubData(plant)]);
  const isMd = session?.user?.role === "admin";
  const { today, views, etas, plan, issue } = data;
  // The day's snapshot is written after the page is sent, so no one waits on it.
  after(() => storeEtas(db, today, etas));

  const active = views.filter((v) => v.state !== "DONE");
  const running = views.filter((v) => v.state === "RUNNING");
  const next = views.find((v) => v.state === "NEXT");
  const waiting = views.filter((v) => v.state === "WAITING");

  // Delivery plan: every order still to make (not given from stock), one line each.
  const rows = deliveryRows(data);
  // Old links (?party=, ?lot=, ?late=1) open the table filtered.
  const party = one(sp.party);
  const lotF = one(sp.lot);
  const lateOnly = one(sp.late) === "1";
  const start = { ...(party ? { party: [party] } : {}), ...(lotF ? { lot: [lotF] } : {}), ...(lateOnly ? { onTime: [ON_TIME.warn, ON_TIME.late] } : {}) };
  const lateCount = rows.filter((r) => Number(r.gap ?? 0) > 0).length;
  const cable = rows.filter((r) => r.product === "Cable");
  const cableLeft = cable.reduce((a, r) => a + Number(r.km), 0);
  const gain = setupGain(plan);
  const weekEnd = addDays(today, 6);
  const thisWeek = cable.filter((r) => r.fgReady && String(r.fgReady) <= weekEnd).reduce((a, r) => a + Number(r.km), 0);

  const csv: (string | number | null)[][] = [
    ["Party", "Order", "Cable", "km", "Lot", "Status", "Conductor ends", "Armouring ends", "FG ready", "Estimated", "Moved (days)", "Customer date", "Gap (days)", "Drums"],
    ...rows.map((r) => [r.party, r.prodOrder, r.cable, r.km, r.lot, r.status, r.conductorEnd, r.armouringEnd, r.fgReady, r.estimated ? "yes" : "", r.moved || "", r.customerDate, r.gap, r.drums ?? "–"]),
  ];

  return (
    <>
      <ClubRunHeader plant={plant} active="" />
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader
          title="Club & Run plan"
          subtitle={`Which lot runs, which is next, and when each order is ready. Balances from the SFG pull of ${issue?.s8PulledAt ?? "–"}; production cards ${issue?.version ?? "not built yet"}.`}
          updated={issue ? dateTime(issue.loadedAt) : undefined}
          actions={
            <div className="flex gap-2 print:hidden">
              <CsvButton name={`delivery-plan-${today}`} rows={csv} />
              <PrintButton />
            </div>
          }
        />

        {/* 5. Summary tiles */}
        <section aria-label="Summary" className="grid grid-cols-2 gap-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4 lg:grid-cols-7">
          <Stat label="Running lots" value={String(running.length)} note={running.map((v) => v.lotNo).join(", ") || "None"} />
          <Stat label="Next lot" value={next?.lotNo ?? "–"} note={next?.whatClubbed ? <span className="line-clamp-2" title={next.whatClubbed}>{next.whatClubbed}</span> : undefined} />
          <Stat label="Cable km left" value={cableLeft.toFixed(1)} unit="km" />
          <Stat label="FG ready this week" value={thisWeek.toFixed(1)} unit="km" note={`to ${shortDay(weekEnd)}`} />
          <Stat label="Late orders" value={String(lateCount)} tone={lateCount ? "critical" : undefined} note={rows.some((r) => r.customerDate) ? undefined : "No customer dates yet"} />
          <Stat label="Waiting (feed / drum / RM)" value={String(waiting.length)} tone={waiting.length ? "warning" : undefined} />
          <Stat label="Bottleneck" value={BOTTLENECK} note={`~7 km a day`} />
        </section>

        {/* 1. Lot line, in run order */}
        <Panel id="gain" title="Club & Run gain" subtitle={`Machine setups on production cards ${issue?.version ?? ""}: with clubbing, against each order set up on its own (without Club & Run).`}>
          {gain.pct === null ? (
            <Empty>No production cards yet.</Empty>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Improvement" value={gain.pct.toFixed(1)} unit="%" note="fewer setups" />
              <Stat label="Setups with Club & Run" value={String(gain.withClub)} />
              <Stat label="Setups without" value={String(gain.without)} note="one per machine, order and job" />
              <Stat label="Setups saved" value={String(gain.saved)} />
            </div>
          )}
        </Panel>

        <Panel id="lots" title="Lots in run order" subtitle="Left to right as they run. Colour shows each lot's state.">
          <ol className="flex snap-x gap-3 overflow-x-auto pb-2">
            {active.map((v, i) => (
              <li key={v.lotNo} className={`w-60 shrink-0 snap-start rounded-panel border p-3 ${STATE[v.state].card}`}>
                <div className="flex items-center gap-2">
                  <span className={`size-2.5 rounded-full ${STATE[v.state].dot} ${v.state === "RUNNING" ? "motion-safe:animate-pulse" : ""}`} aria-hidden />
                  <span className="text-caption font-semibold text-ink-2">{STATE[v.state].label}</span>
                  <span className="num ml-auto text-caption text-ink-3">#{v.runOrder}</span>
                </div>
                <div className="mt-1 text-body font-semibold">{v.lotNo}</div>
                <p className="line-clamp-2 min-h-8 text-caption text-ink-2" title={v.whatClubbed ?? undefined}>
                  {v.whatClubbed ?? "–"}
                </p>
                <div className="num mt-2 flex items-baseline justify-between text-label">
                  <span>{v.totalKm} km</span>
                  <span className="text-ink-2">{v.pctDone}% done</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ground" role="img" aria-label={`${v.pctDone}% done`}>
                  <div className="h-full rounded-full bg-good" style={{ width: `${v.pctDone}%` }} />
                </div>
                <div className="mt-2 text-caption">
                  Expected finish: <span className="num font-medium">{d(v.finish)}</span>
                  {v.finishEstimated && <span className="text-ink-3"> (estimated)</span>}
                </div>
                {v.now && <div className="mt-1 text-caption text-good">{v.now}</div>}
                {v.reason && <div className="mt-1 text-caption text-warning">{v.reason}</div>}
                {isMd && (
                  <div className="mt-2 flex gap-1 print:hidden">
                    {i > 0 && (
                      <ActionButton variant="quiet" action={moveLot.bind(null, v.lotNo, -1)}>
                        ← Earlier
                      </ActionButton>
                    )}
                    {i < active.length - 1 && (
                      <ActionButton variant="quiet" action={moveLot.bind(null, v.lotNo, 1)}>
                        Later →
                      </ActionButton>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {views.length > active.length && <p className="mt-2 text-caption text-ink-2">Done: {views.filter((v) => v.state === "DONE").map((v) => v.lotNo).join(", ")}</p>}
        </Panel>

        {/* 2. Stage-wise progress */}
        <Panel id="progress" title="Stage progress" subtitle="Made / ordered at each stage, with start and end on the production cards. The stage running today is marked.">
          <div className="space-y-4">
            {active.filter((v) => v.totalKm > 0 && ["RUNNING", "NEXT", "WAITING"].includes(v.state)).map((v) => (
              <StageBar key={v.lotNo} v={v} />
            ))}
          </div>
          <details className="mt-4">
            <summary className="cursor-pointer text-label text-primary">Other lots ({active.filter((v) => v.totalKm > 0 && !["RUNNING", "NEXT", "WAITING"].includes(v.state)).length})</summary>
            <div className="mt-3 space-y-4">
              {active.filter((v) => v.totalKm > 0 && !["RUNNING", "NEXT", "WAITING"].includes(v.state)).map((v) => (
                <StageBar key={v.lotNo} v={v} />
              ))}
            </div>
          </details>
        </Panel>

        {/* 3. Timeline */}
        <Panel id="timeline" title="Machine timeline" subtitle={`Production cards ${issue?.version ?? ""}: each lot in its own colour. Red line = today. Click a cell for its jobs.`}>
          {plan.length ? <Gantt plan={plan} today={today} views={views} /> : <Empty>No production cards yet.</Empty>}
        </Panel>

        {/* 4. Expected delivery plan */}
        <Panel
          id="delivery"
          title="Expected delivery plan"
          subtitle="One line per order. FG ready is the last outer-sheath day on the cards; beyond them, estimated at ~7 km a day on Armouring 5. On time: green before the customer's date, amber up to 5 days late, red more than 5 days late. The MD types customer dates here (not in ERP yet). ↑ / ↓ = moved since the day before."
        >
          <DeliveryTable props={await tableProps({ name: "club-delivery", machineCode: plant.toUpperCase(), initialFilters: start })} isMd={isMd} />
        </Panel>
      </main>
    </>
  );
}

function StageBar({ v }: { v: LotView }) {
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline gap-2 text-label">
        <span className="font-semibold">{v.lotNo}</span>
        <span className="text-caption text-ink-2">{STATE[v.state].label}</span>
        {v.now && <span className="text-caption text-good">{v.now}</span>}
      </div>
      <ol className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-6">
        {v.stages.filter((s) => s.net > 0 || s.start || !s.unit).map((s) => {
          const pct = s.net > 0 ? Math.min(100, Math.round((100 * s.done) / s.net)) : 0;
          return (
            <li key={s.stage} className={`rounded-control border p-2 ${s.active ? "border-good" : "border-line-2"}`}>
              <div className="flex items-center gap-1.5 text-caption font-medium">
                {s.active && <span className="size-2 rounded-full bg-good motion-safe:animate-ping" aria-hidden />}
                {s.stage}
                <span className="num ml-auto text-ink-2">{s.net > 0 ? `${pct}%` : ""}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ground">
                <div className={`h-full rounded-full ${pct >= 100 ? "bg-good" : "bg-primary"}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="num mt-1 text-caption text-ink-2">{s.net > 0 ? `${s.done} / ${s.net} ${s.unit} · ${Math.max(0, Math.round((s.net - s.done) * 100) / 100)} left` : s.unit ? "–" : "after Kharagpur"}</div>
              {(s.start || s.end) && (
                <div className="num text-caption text-ink-3">
                  {d(s.start)} → {d(s.end)}
                </div>
              )}
              {s.active && <div className="text-caption text-good">{s.active}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Gantt({ plan, today, views }: { plan: PlanIn[]; today: string; views: LotView[] }) {
  const start = plan.map((r) => r.day).sort()[0];
  const last = plan.map((r) => r.day).sort().at(-1)!;
  const n = Math.min(30, Math.round((Date.parse(last) - Date.parse(start)) / 86_400_000) + 1);
  const days = Array.from({ length: n }, (_, i) => addDays(start, i));
  const machines = MACHINE_ORDER.filter((m) => plan.some((r) => r.machine === m));
  const lotOrder = views.map((v) => v.lotNo).filter((l) => plan.some((r) => r.lot === l));
  const colour = (lot: string) => SERIES[lotOrder.indexOf(lot)] ?? OTHER;
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-caption">
        {lotOrder.map((l) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm" style={{ background: colour(l) }} aria-hidden />
            {l}
          </span>
        ))}
      </div>
      {/* A chart, not a data table: machines down, days across, one CSS grid. */}
      <div className="overflow-x-auto">
        <div className="grid w-max text-caption" style={{ gridTemplateColumns: `auto repeat(${days.length}, minmax(3.5rem, 1fr))` }}>
          <div className="sticky left-0 z-10 bg-surface px-2 text-left text-ink-2">Machine</div>
          {days.map((day) => (
            <div key={day} className={`num px-1 text-center ${day === today ? "text-critical" : "text-ink-2"}`}>
              {shortDay(day)}
            </div>
          ))}
          {machines.map((m) => (
            <Fragment key={m}>
              <div className={`sticky left-0 z-10 whitespace-nowrap border-t border-line-2 px-2 py-1 text-left font-medium ${m === BOTTLENECK ? "bg-critical-bg text-critical" : "bg-surface"}`}>
                {m}
                {m === BOTTLENECK && <span className="block font-normal">bottleneck</span>}
              </div>
              {days.map((day) => {
                const jobs = plan.filter((r) => r.machine === m && r.day === day && r.qty > 0);
                const lots = [...new Set(jobs.map((r) => r.lot))];
                return (
                  <div key={day} className={`border-t border-line-2 px-0.5 py-1 align-top ${m === BOTTLENECK ? "bg-critical-bg" : ""} ${day === today ? "border-l-2 border-l-critical" : ""}`}>
                    {jobs.length > 0 && (
                      <details className="group relative">
                        <summary className="flex cursor-pointer list-none flex-col gap-0.5" title={jobs.map((j) => `${j.lot} ${j.prodOrder} ${j.qty} ${j.unit}`).join("\n")}>
                          {lots.map((l) => (
                            <span key={l} className="block">
                              <span className="block h-2 rounded-sm" style={{ background: colour(l) }} aria-hidden />
                              <span className="text-[10px] leading-tight">{l}</span>
                            </span>
                          ))}
                        </summary>
                        <div className="absolute left-0 top-full z-20 mt-1 w-72 rounded-control border border-line bg-surface p-2 shadow-lg">
                          <div className="mb-1 font-medium">
                            {m} · {shortDay(day)}
                          </div>
                          <ul className="space-y-1.5">
                            {jobs.map((j, i) => (
                              <li key={i}>
                                <span className="num font-medium">{j.prodOrder}</span> · {j.lot} · <span className="num">{j.qty} {j.unit}</span>
                                <div className="text-ink-2">{stageName(j)} – {j.job}</div>
                                <div className="text-ink-3">Feed: {j.feed}</div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </>
  );
}

const stageName = (j: PlanIn) => ({ CONDUCTOR: "Conductor", INSULATION: "Insulation", LAYING: "Laying", INNER: "Inner sheath", ARMOURING: "Armouring", FINISH: "Outer sheath", CURING: "Curing" })[stageOfJob(j)];
