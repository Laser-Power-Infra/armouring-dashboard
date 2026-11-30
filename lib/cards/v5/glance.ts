// Card 2 of 8 – All machines at a glance (2_All_Machines_at_a_Glance_Developer_Guide_v1.md, section 5).
import { actbox, dMonY, doc, esc, kv, orTbc, table, tag, tr, type Action } from "./html.ts";
import type { MachineView, Model } from "./model.ts";

export const loadTag = (mv: MachineView) => tag(mv.loadLabel, mv.load === "BOTTLENECK" ? "f" : mv.load === "NORMAL" ? "" : "s");

/** Machine × date strip (5.2): qty per day 1 dp on blue, "✓" for WD machines, bottleneck orange, "–" grey. */
export function strip(m: Model, machines: MachineView[]) {
  const head = m.days.map((d) => `<th>${+d.slice(8)}<br>${"SMTWTFS"[new Date(`${d}T00:00:00Z`).getUTCDay()]}</th>`).join("");
  const rows = machines
    .map((mv) => {
      const cells = m.days
        .map((d) => (mv.workDays.has(d) ? `<td class='${mv.name === m.bottleneck ? "bn" : "w"}'>${mv.isWd ? "✓" : (mv.qtyByDay.get(d) ?? 0).toFixed(1)}</td>` : `<td class='o'>–</td>`))
        .join("");
      return `<tr><td style='text-align:left;white-space:nowrap'><b>${esc(mv.name)}</b></td>${cells}</tr>`;
    })
    .join("");
  return `<table class=strip data-section='machine-date'><thead><tr class=cont><th colspan=${m.days.length + 1}>Machine × date (continued)</th></tr><tr><th style="text-align:left">Machine</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export const STRIP_LEGEND =
  "<div class=leg><span><i style='background:#1c3a6b'></i>Working day · qty</span><span><i style='background:#c2410c'></i>Bottleneck machine</span><span>– = off day</span><span>✓ = runs</span></div>";

export function renderGlance(m: Model): string {
  const { machines, period } = m;
  const fields = (extra: [string, string, boolean?][]) =>
    kv("fields", [["Period from", esc(dMonY(period.from))], ["Period to", esc(dMonY(period.to))], ["Days", String(period.days)], ["Data as of", orTbc(m.asOf)], ...extra]);

  // A4 rows for every machine with men "to confirm", then A5 rows for every Low / No-work machine (5.1).
  const actions: Action[] = [
    ...machines.filter((mv) => mv.menTbc).map((mv) => ({ item: `${mv.name} · Men per shift`, action: m.actionLabel("FILL_MEN"), who: m.owner("FILL_MEN"), by: m.byTime })),
    ...machines.filter((mv) => mv.load === "LOW" || mv.load === "NO_WORK").map((mv) => ({ item: `${mv.name} · ${mv.loadLabel}`, action: m.actionLabel("LABOUR_OTHER_USE"), who: m.owner("LABOUR_OTHER_USE"), by: m.byTime })),
  ];
  const glance = table(
    "glance",
    "All machines",
    [{ head: "Machine" }, { head: "Section" }, { head: "Shift" }, { head: "Working days", cls: "n" }, { head: "Card days", cls: "n" }, { head: "Planned", cls: "n" }, { head: "Unit" }, { head: "Load" }, { head: "Men per shift", cls: "n" }, { head: "Labour on off days" }],
    `<tbody>${machines
      .map((mv) =>
        tr([
          [`<b>${esc(mv.name)}</b>`], [esc(mv.section)], [esc(mv.shift)], [String(mv.workingDays), "n"], [String(period.days), "n"], [esc(mv.planned), "n"], [esc(mv.planned === "–" ? "" : mv.unit)], [loadTag(mv)],
          [`<span class='${mv.menTbc ? "att" : ""}'>${esc(mv.men)}</span>`, "n"], [mv.load === "LOW" || mv.load === "NO_WORK" ? "Other purposes" : "–"],
        ]),
      )
      .join("")}</tbody>`,
  );

  return doc("All machines at a glance", m.issue.cardNo, m.issue.review, m.watermark, [
    {
      title: "All machines at a glance",
      label: m.label("page:All machines at a glance"),
      body: fields([["Machines", String(machines.length)], ["Working", String(m.counts.working)]]) + actbox(actions) + glance,
    },
    {
      title: "Machine × date",
      label: m.label("page:All machines at a glance p2"),
      body: fields([["Bottleneck", orTbc(m.bottleneck), true], ["Cell", "qty per day"]]) + actbox([]) + strip(m, machines) + STRIP_LEGEND,
    },
  ]);
}
