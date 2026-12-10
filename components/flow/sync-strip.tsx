import { FLOW_SOURCES, FLOW_STALE_MS, type FlowSource, type SyncStatus } from "@/lib/flow/types";
import { dateTime, int } from "@/lib/format";

type State = { tone: "good" | "critical"; word: string };

/** Server components only, at request time (after connection()): compares against the current time. */
function stateOf(s: SyncStatus | undefined): State {
  const now = Date.now();
  if (!s?.finishedAt) return { tone: "critical", word: "Never synced" };
  if (s.problem) return { tone: "critical", word: `Problem: ${s.problem}` };
  if (now - Date.parse(s.finishedAt) > FLOW_STALE_MS) return { tone: "critical", word: "Older than 1 hour" };
  return { tone: "good", word: "Up to date" };
}

/**
 * Baseline B4 "Sync health": each source the page reads, with its last sync. Red with words when older than an hour,
 * never synced or with a problem: status is a word and an icon, never colour alone.
 * Call only at request time (after connection()): it compares against the current time.
 */
export function SyncStrip({ sources, statuses, labels = {} }: { sources: FlowSource[]; statuses: SyncStatus[]; labels?: Partial<Record<FlowSource, string>> }) {
  const rows = sources.map((source) => {
    const s = statuses.find((x) => x.source === source);
    return { source, s, state: stateOf(s) };
  });
  const bad = rows.filter((r) => r.state.tone === "critical").length;
  return (
    <section aria-label="Last synced" className={`rounded-panel border px-4 py-2.5 ${bad ? "border-critical bg-critical-bg" : "border-line-2 bg-surface"}`}>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-label">
        <span className={`font-semibold ${bad ? "text-critical" : "text-ink"}`}>
          {bad ? `Last synced: ${bad} of ${rows.length} ${rows.length === 1 ? "source" : "sources"} out of date` : "Last synced"}
        </span>
        {rows.map(({ source, s, state }) => (
          <span key={source} className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${state.tone === "critical" ? "text-critical" : "text-ink-2"}`}>
            <span aria-hidden className="font-bold">{state.tone === "critical" ? "!" : "✓"}</span>
            <span className={state.tone === "critical" ? "font-medium" : "text-ink"}>{labels[source] ?? FLOW_SOURCES[source]}</span>
            {s?.finishedAt && <span className="num">{dateTime(new Date(s.finishedAt))} IST</span>}
            {s?.finishedAt && !s.problem && <span className="num">· {int(s.rows)} rows</span>}
            <span className={state.tone === "critical" ? "font-semibold" : "sr-only"}>· {state.word}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

type Labels = Partial<Record<FlowSource, string>>;
const rowsOf = (sources: FlowSource[], statuses: SyncStatus[], labels: Labels) =>
  sources.map((source) => {
    const s = statuses.find((x) => x.source === source);
    return { source, label: labels[source] ?? FLOW_SOURCES[source], s, state: stateOf(s) };
  });

/**
 * A page header's data time and source list (user, 10-Dec-26: one short muted "Updated" line). `updated`: the oldest
 * source's last sync, then any source out of date in red words. `sources`: each source's last sync, for the info tip.
 * Call only at request time (after connection()).
 */
export function syncHeader(sources: FlowSource[], statuses: SyncStatus[], labels: Labels = {}) {
  const rows = rowsOf(sources, statuses, labels);
  const times = rows.flatMap((r) => (r.s?.finishedAt ? [Date.parse(r.s.finishedAt)] : []));
  const bad = rows.filter((r) => r.state.tone === "critical");
  return {
    updated: (
      <>
        {times.length ? dateTime(new Date(Math.min(...times))) : "–"}
        {bad.length > 0 && (
          <span className="ml-2 font-medium text-critical">
            <span aria-hidden>! </span>
            {bad.length === 1 ? `${bad[0].label}: ${bad[0].state.word}` : `${bad.length} of ${rows.length} sources out of date`}
          </span>
        )}
      </>
    ),
    sources: (
      <ul className="mt-2 space-y-0.5">
        {rows.map(({ source, label, s, state }) => (
          <li key={source} className={state.tone === "critical" ? "text-critical" : undefined}>
            {label}
            {s?.finishedAt && <span className="num"> · {dateTime(new Date(s.finishedAt))}</span>}
            {s?.finishedAt && !s.problem && <span className="num"> · {int(s.rows)} rows</span>}
            {state.tone === "critical" && <span className="font-medium"> · {state.word}</span>}
          </li>
        ))}
      </ul>
    ),
  };
}
