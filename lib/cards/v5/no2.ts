// Parts 4–8 in the Card No. 2 layout (KGP_Production_Card_Templates v2, 28-Nov-26): per section the section-head card,
// one machine card per working machine and the inspection card. The templates' markup and fixed wording are kept as given;
// every value comes from the stored issue (plan rows, men) and the R2 tables (sections, machines, rates, labels, owners).
import { ddMonYy } from "../calendar.ts";
import type { Feed, PlanRow } from "../sheet.ts";
import { CHECKS } from "./checks.ts";
import { addDays, dMon, dMonY, esc, one, two, weekday, type Action } from "./html.ts";
import type { MachineView, Model } from "./model.ts";
import { CARD5_CSS } from "./style.ts";
import { NO2_BASE, NO2_INSPECTION, NO2_MACHINE, NO2_SECTION } from "./style2.ts";

type Section = Model["d"]["r2"]["sections"][number];
const FONT = CARD5_CSS.match(/@font-face\{[^}]*\}/g)?.join("") ?? "";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "01 Dec", as the templates print a date. */
const dd = (d: string) => `${d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
const live = (rows: PlanRow[]) => rows.filter((j) => j.qty > 0);

// ---- template macros ----
const frame = (m: Model) => ({
  card: m.issue.cardNo ?? "–",
  issued: ddMonYy(m.d.issue.issueDate),
  period: `${dMon(m.d0)} – ${dMonY(m.periodEnd)} · ${m.nDays} days`,
  wm: m.issue.review ? `<div class="wm">${esc(m.watermark)}</div>` : "",
});
const top = (m: Model, left: string, no: number, total: number, red = false) =>
  `<div class="top${red ? " red" : ""}"><span>${esc(left)} · Production Card No. ${frame(m).card} · Page ${no} of ${total}</span><span>Kharagpur · issued ${frame(m).issued}</span></div>`;
const label = (kind: "action" | "navy" | "info", text: string) => `<span class="lbl ${kind === "action" ? "act" : kind}">${esc(text)}</span>`;
const actionBox = (rows: Action[]) =>
  `<div class="act-box"><div class="act-bar"><span class="w">⚠</span> ACTION REQUIRED – who must act, and by when</div>\n<table class="act"><thead><tr><th>#</th><th>Item</th><th>Action</th><th>Who</th><th>By when</th></tr></thead><tbody>${rows
    .map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.item)}</td><td>${esc(a.action)}</td><td class="who">${esc(a.who)}</td><td>${esc(a.by)}</td></tr>`)
    .join("")}</tbody></table></div>`;
const doc = (title: string, css: string, pages: string[]) =>
  `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>\n<style>\n${FONT}\n${NO2_BASE}\n\n${css}\n</style></head>\n<body>\n${pages.join("\n")}\n</body></html>`;

// ---- values from the plan and R2 ----
const sectionOf = (m: Model, no: number) => {
  const s = m.d.r2.sections.find((x) => x.cardNo === no);
  if (!s) throw new Error(`No card ${no} in the rules`);
  return { s, list: m.machines.filter((mv) => mv.section === s.section).toSorted((a, b) => a.seq - b.seq) };
};
const party = (j: PlanRow) => [j.customer, j.cable].filter((x) => x && x !== "–").join(" · ") || j.partyCable;
const spec = (j: PlanRow) => j.jobSpec ?? j.job;
const feedText = (m: Model, f: Feed) => `${f.item} · ${f.fromMachine ?? m.feedLabel(f.source)}`;
const planned = (mv: MachineView) => (mv.planned === "–" ? "–" : `${mv.planned} ${mv.unit}`);
const workingDays = (m: Model, mv: MachineView) => `${mv.workingDays} of ${m.nDays}`;
/** R2 rates of a machine: "40 km/day", "Adani 12 core km/day · Other 11 t Al/day"; "All" prints no condition. */
const rate = (m: Model, mv: MachineView) =>
  m.d.r2.rates.filter((r) => r.machine === mv.name).toSorted((a, b) => a.seq - b.seq).map((r) => [r.condition === "All" ? "" : r.condition, r.value, r.unit].filter(Boolean).join(" ")).join(" · ") || "–";
/** What the machine makes: its orders in run order as "Customer 301 → …"; a WD machine, the item it feeds. */
const makes = (m: Model, mv: MachineView) =>
  (mv.isWd ? uniq(m.d.jobs.flatMap((j) => (j.feeds ?? []).filter((f) => f.fromMachine === mv.name).map((f) => f.item))).join(" · ") : uniq(live(mv.rows).map((j) => `${j.customer ?? party(j)} ${j.prodOrder.slice(-3)}`)).join(" → ")) || "–";
const feedFrom = (m: Model, mv: MachineView) => uniq(mv.rows.flatMap((j) => (j.feeds ?? []).map((f) => feedText(m, f)))).join(" · ") || mv.feedFrom.join(" · ") || "–";
const loadClass = (mv: MachineView) => (mv.load === "BOTTLENECK" ? "red-t" : mv.load === "NORMAL" ? "" : "or-t");

/** Days of mv with a job change: a job whose spec differs from the machine's previous job, or change = true. */
function changeDays(mv: MachineView) {
  const out = new Set<string>();
  let prev: string | null = null;
  for (const j of live(mv.rows)) {
    if (j.change || (prev !== null && spec(j) !== prev)) out.add(j.day);
    prev = spec(j);
  }
  return out;
}

/** To-confirm rows of this issue that name the machine, as actions (who from the row, by the action time). */
const confirms = (m: Model, mv: MachineView): Action[] =>
  m.d.toConfirm
    .filter((t) => t.machine.split(/ · |, /).includes(mv.name))
    .map((t) => ({ item: `${mv.name} · ${t.orderRef}`, action: `${m.actionLabel("CONFIRM")} · ${t.field} · ${t.valueUsed}`, who: t.who, by: m.byTime }));
const run = (m: Model, item: string, code: string, s: Section): Action => ({ item, action: m.actionLabel(code), who: s.supervisors, by: m.label(`by:${code}`) });
const machineActions = (m: Model, mv: MachineView, s: Section): Action[] => [
  ...(mv.workingDays > 0 ? [run(m, mv.name, "RUN_JOBS", s), run(m, mv.name, "ERP_ENTRY", s)] : []),
  ...mv.actions,
  ...confirms(m, mv),
];

// ---- 1 For section head ----
function calendar(m: Model, mv: MachineView) {
  const start = addDays(m.d0, -((weekday(m.d0) + 6) % 7));
  const end = addDays(m.periodEnd, (7 - weekday(m.periodEnd)) % 7);
  const chg = changeDays(mv);
  const weeks: string[] = [];
  for (let w = start; w <= end; w = addDays(w, 7)) {
    const cells = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(w, i);
      const cls = d < m.d0 || d > m.periodEnd ? "n" : mv.workDays.has(d) ? "g" : "y";
      const halt = m.d.issue.halts?.find((h) => h.machine === mv.name && h.day === d);
      const q = cls === "n" ? "" : cls === "y" ? (halt?.note ?? "off") : mv.isWd ? "runs" : one(mv.qtyByDay.get(d) ?? 0);
      return `<td class="${cls}"><span class="d">${+d.slice(8)}${cls !== "n" && chg.has(d) ? " ●" : ""}</span>${q ? `<br><span class="${cls === "g" ? "q" : ""}">${esc(q)}</span>` : ""}</td>`;
    });
    weeks.push(`<tr>${cells.join("")}</tr>`);
  }
  return weeks.join("");
}

function jobs(m: Model, mv: MachineView) {
  const days = [...Map.groupBy(mv.rows, (j) => j.day)];
  if (!days.length) return "";
  const body = days
    .map(([day, rows]) =>
      rows
        .map((j, i) => {
          const feeds = j.feeds ?? [];
          const flag = j.feedStatus === "halt" ? m.actionLabel("VOLTAGE_HALT") : (j.drumNote ?? "");
          const material = j.materials?.length ? j.materials.map((x) => `${x.material} ${Math.round(x.kg).toLocaleString("en-US")} kg`).join(" · ") : j.material;
          return `<tr>${i === 0 ? `<td class="d" rowspan="${rows.length}">${dd(day)}</td>` : ""}<td>${esc(j.prodOrder)}${j.mc ? `<span class="sm">${esc(j.mc)}</span>` : ""}</td><td>${esc(party(j))}<span class="sm">${esc(spec(j))}</span></td><td>${esc(j.sizeCore)}</td><td>${esc(j.lot)}</td><td class="q">${j.feedStatus === "halt" ? "–" : esc(`${two(j.qty)} ${j.unit}`)}</td><td>${esc(material)}</td><td>${esc(uniq(feeds.map((f) => feedText(m, f))).join(" · ") || j.feed)}${flag ? `<span class="or-t sm2"><br>${esc(flag)}</span>` : ""}</td></tr>`;
        })
        .join(""),
    )
    .join("");
  return `\n<div class="h2">${esc(mv.name)} – jobs, day by day</div>\n<table class="jobs"><colgroup><col style="width:7%"><col style="width:11%"><col style="width:22%"><col style="width:11%"><col style="width:6%"><col style="width:9%"><col style="width:18%"><col style="width:16%"></colgroup><thead><tr><th>Date</th><th>Production order · MC</th><th>Party · cable · job</th><th>Core</th><th>Lot</th><th class="r">Planned qty</th><th>Material</th><th>Feed</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function renderSectionHead(m: Model, no: number): string {
  const { s, list } = sectionOf(m, no);
  const f = frame(m);
  const total = list.length + 1;
  const max = Number(m.label("format:sectionOverviewMaxActions", "12"));
  const all = [run(m, s.title, "RUN_MACHINE_PAGES", s), ...list.flatMap((mv) => [...mv.actions, ...confirms(m, mv)])];
  const acts = all.length > max ? [...all.slice(0, max), { item: `+ ${all.length - max} more`, action: "See machine pages", who: "–", by: "–" }] : all;
  const band = `<div class="band">For: ${esc(s.head)}</div>`;
  const first = `<section class="page">${f.wm}\n${top(m, s.title, 1, total)}\n${band}\n<div class="ttl">${esc(s.title)} – section card</div>\n<div class="sub">${esc(f.period)}</div>\n${label("action", `FOR ACTION – ${s.head} · shift supervisors`)}\n${actionBox(acts)}\n<table class="mt mtab"><thead><tr><th>Machine</th><th>Group</th><th>Section</th><th class="r">Working days</th><th class="r">Planned</th><th>Load</th><th class="r">Men / shift</th></tr></thead><tbody>${list
    .map((mv) => `<tr><td class="b">${esc(mv.name)}</td><td>${esc(mv.grp)}</td><td>${esc(mv.section)}</td><td class="r">${workingDays(m, mv)}</td><td class="r">${esc(planned(mv))}</td><td${loadClass(mv) ? ` class="${loadClass(mv)}"` : ""}>${esc(mv.loadLabel)}</td><td class="r">${esc(mv.men)}</td></tr>`)
    .join("")}</tbody></table>\n</section>`;
  const pages = list.map((mv, i) => {
    const slow = mv.load === "BOTTLENECK";
    const info: [string, string, string?][] = [
      ["Machine group", mv.grp], ["Makes", makes(m, mv)], ["Rate / limit", rate(m, mv)], ["Feed from", feedFrom(m, mv)],
      ["Men per shift", `${mv.men} · names: Labour Allocation Card`], ["Working days", workingDays(m, mv)], ["Planned", planned(mv)], ["Load", mv.loadLabel, loadClass(mv)],
    ];
    return `<section class="page">${f.wm}\n${top(m, `${s.title} · ${mv.name}`, i + 2, total, slow)}\n${band}\n<div class="ttl${slow ? " red" : ""}">${esc(mv.name)}${slow ? " – SLOWEST STEP" : ""}</div>\n<div class="sub">${esc(mv.grp)} · ${esc(f.period)}</div>\n${
      mv.workingDays > 0 ? label("action", `FOR ACTION – shift supervisors and machine operators · ${mv.name}`) : label("info", `FOR INFORMATION ONLY – ${mv.name}`)
    }\n${actionBox(machineActions(m, mv, s))}\n<div class="two">\n<div class="ic"><table class="info"><tbody>\n${info
      .map(([k, v, c]) => `<tr><td>${k}</td><td${c ? ` class="${c}"` : ""}>${esc(v)}</td></tr>`)
      .join("\n")}\n</tbody></table></div>\n<div>\n<table class="cal"><thead><tr><th>Mon</th><th>Tue</th><th>Wed</th><th>Thu</th><th>Fri</th><th>Sat</th><th>Sun</th></tr></thead><tbody>${calendar(m, mv)}</tbody></table>\n<div class="legend">green = working day · qty &nbsp; yellow = off / halt &nbsp; grey = outside card period &nbsp; ● = job change</div>\n</div>\n</div>${jobs(m, mv)}\n</section>`;
  });
  return doc(`${s.title} · Production Card No. ${f.card}`, NO2_SECTION, [first, ...pages]);
}

// ---- 2 For machine ----
/** Machines with a machine card: every machine of the section with a job line (WD machines run to the machines they feed). */
export const machineCards = (m: Model, no: number) => sectionOf(m, no).list.filter((mv) => !mv.isWd && mv.jobLines > 0);

const cb = `<span class="cb"></span>`;
export function renderMachineCard(m: Model, no: number, name: string): string {
  const { s } = sectionOf(m, no);
  const mv = machineCards(m, no).find((x) => x.name === name);
  if (!mv) throw new Error(`No machine card for ${name}`);
  const f = frame(m);
  const chg = changeDays(mv);
  const pages = m.days.map((day, i) => {
    const rows = live(mv.rows.filter((j) => j.day === day));
    const noWork = !rows.length;
    const extra: Action[] = [
      ...(chg.has(day) ? uniq(rows.map(spec)).map((x) => ({ item: mv.name, action: `${m.actionLabel("SETUP_CHANGE")} · ${x}`, who: m.owner("SETUP_CHANGE"), by: dd(day) })) : []),
      ...rows.filter((j) => j.drumNote).map((j) => ({ item: `${mv.name} · ${j.prodOrder}`, action: j.drumNote!, who: m.owner("ASSEMBLE_FG_DRUM"), by: dd(addDays(day, -1)) })),
      ...(m.d.issue.halts ?? []).filter((h) => h.machine === mv.name && h.day === day).map((h) => ({ item: `${mv.name} · ${h.note}`, action: `${m.actionLabel("VOLTAGE_HALT")} · ${h.detail}`, who: m.owner("VOLTAGE_HALT"), by: dd(day) })),
    ];
    const date = dd(day);
    const acts: Action[] = [
      { item: mv.name, action: "Run jobs · order below", who: "Machine operator", by: date },
      { item: mv.name, action: "Tick · actual qty · stoppage", who: "Machine operator", by: `${date} · shift end` },
      { item: mv.name, action: "Check · sign · ERP entry", who: "Shift supervisor", by: `${date} · shift end` },
      ...extra,
    ];
    const jobRows = noWork
      ? `<tr><td class="nw" colspan="7">No work</td></tr>`
      : rows.map((j, k) => `<tr><td>${k + 1}</td><td><b>${esc(j.prodOrder)}</b><span class="sm">${esc(j.mc)}</span></td><td>${esc(party(j))}<span class="sm">${esc(`${spec(j)} · ${j.sizeCore} · lot ${j.lot}`)}</span></td><td class="q"><b>${two(j.qty)}</b> ${esc(j.unit)}</td><td>${cb} Yes<br>${cb} No</td><td></td><td></td></tr>`).join("");
    const stop = ["Repair / breakdown", "No material", "No power", "No man", "Setup change", "Other"].map((r) => `<tr><td>${cb} ${r}</td><td></td><td></td></tr>`).join("");
    return `<section class="page">${f.wm}\n${top(m, `${mv.name} · Machine Card`, i + 1, m.days.length)}\n<div class="band or">For: Paste on machine – operator</div>\n<div class="head"><div><div class="ttl">${esc(mv.name)}</div><div class="sub">Machine card · ${esc(s.title)}</div>\n${label("navy", "FOR ACTION – machine operator · shift supervisor")}</div>\n<div class="datebox${noWork ? " or" : ""}">${date}${noWork ? " · No work" : ""}</div></div>\n${actionBox(acts)}\n<table class="info"><tbody>\n<tr><td>Machine group</td><td>${esc(mv.grp)}</td></tr>\n<tr><td>Rate / limit</td><td>${esc(rate(m, mv))}</td></tr>\n<tr><td>Men per shift</td><td>${esc(mv.men)}</td></tr>\n<tr><td>Shift</td><td>${cb} Day ${cb} Night</td></tr>\n</tbody></table>\n<div class="h2">Jobs planned – ${date}</div>\n<table class="jobs"><thead><tr><th>#</th><th>Production order · MC</th><th>Party · cable · job</th><th class="r">Planned qty</th><th>Ran?</th><th class="w13">Actual qty</th><th class="w13">Drum no.</th></tr></thead><tbody>${jobRows}</tbody></table>\n<div class="h2">Other item run on this machine</div>\n<table class="blank"><thead><tr><th>#</th><th>Production order</th><th>Item</th><th>Qty</th><th>Drum no.</th></tr></thead><tbody>\n<tr><td>1</td><td></td><td></td><td></td><td></td></tr><tr><td>2</td><td></td><td></td><td></td><td></td></tr>\n</tbody></table>\n<div class="h2">Stoppage</div>\n<table class="stop"><thead><tr><th>Reason</th><th>From</th><th>To</th></tr></thead><tbody>${stop}</tbody></table>\n<table class="sign mt"><thead><tr><th>Operator name · sign</th><th>Shift supervisor · sign</th></tr></thead><tbody><tr><td></td><td></td></tr></tbody></table>\n</section>`;
  });
  return doc(`${mv.name} · Machine Card · Production Card No. ${f.card}`, NO2_MACHINE, pages);
}

// ---- 3 For inspection ----
/** One page per day per machine of the section that has an inspection checklist (R2 machines.inspection) and works that day. */
export function inspectionPages(m: Model, no: number) {
  const { list } = sectionOf(m, no);
  const review = m.label("format:inspectionReviewTime");
  return m.days.flatMap((day) =>
    list
      .filter((mv) => mv.workDays.has(day) && m.d.r2.machines.find((x) => x.machine === mv.name)?.inspection)
      .map((mv) => ({
        machine: mv.name,
        variant: m.d.r2.machines.find((x) => x.machine === mv.name)!.inspection!,
        date: dd(day),
        reviewBy: `${dd(addDays(day, 1))} · ${review}`,
        ...(mv.isWd
          ? { planLabel: "Feeds", planText: (m.d.workDaysFrom[mv.name] ?? []).filter((x) => m.machines.find((y) => y.name === x)?.workDays.has(day)).join(" · ") }
          : { planLabel: "Planned today", planText: live(mv.rows.filter((j) => j.day === day)).map((j) => [j.prodOrder, j.customer ?? party(j), spec(j), j.sizeCore === "–" ? "" : j.sizeCore, `${one(j.qty)} ${j.unit}`].filter(Boolean).join(" · ")).join(" · ") }),
      })),
  );
}

export function renderInspection(m: Model, no: number): string {
  const { s } = sectionOf(m, no);
  const f = frame(m);
  const list = inspectionPages(m, no);
  const opts = (o: string[]) => `<td class="op">${o.map((x) => `<span class="cb"></span><span class="o">${esc(x)}</span>`).join(" ")}</td>`;
  const pages = list.map((pg, i) => {
    const checks = (CHECKS[pg.variant] ?? [])
      .map((c) => (c.length === 1 ? `<tr class="grp"><td colspan="5">${esc(c[0])}</td></tr>` : `<tr><td>${esc(c[0])}</td>${(c[1] === "m" ? `<td class="m">${esc(pg.machine)}</td>` : typeof c[1] === "string" ? "<td></td>" : opts(c[1])).repeat(4)}</tr>`))
      .join("\n");
    const head = `<thead><tr><th>Check</th><th>Day · check 1</th><th>Day · check 2</th><th>Night · check 1</th><th>Night · check 2</th></tr></thead>`;
    return `<section class="page">${f.wm}\n${top(m, `${pg.machine} · Inspection Card · ${s.title}`, i + 1, list.length)}\n<div class="band or">For: Inspection (QC) – inspector on shift</div>\n<div class="head"><div><div class="ttl">${esc(pg.machine)}</div><div class="sub">Inspection card · ${esc(pg.variant)}</div>\n${label("navy", "FOR ACTION – QC inspector · QC head")}</div>\n<div class="datebox">${pg.date}</div></div>\n${actionBox([
      { item: pg.machine, action: "Check · 2 times per shift · fill all rows", who: "QC inspector on shift", by: `${pg.date} · each shift` },
      { item: pg.machine, action: "Not OK · stop · inform shift supervisor", who: "QC inspector on shift", by: "Same time" },
      { item: pg.machine, action: "Review · sign", who: "QC head", by: pg.reviewBy },
    ])}\n<div class="plan"><b>${pg.planLabel}:</b> ${esc(pg.planText || "–")}</div>\n<table class="chk${pg.variant === "Sheath" ? " v-sheath" : ""}">${head}<tbody>\n${checks}\n</tbody></table>\n<table class="chk chk2">${head}<tbody>\n<tr><td>Time (hh:mm)</td>${"<td></td>".repeat(4)}</tr>\n<tr><td>Result</td>${opts(["OK", "Not OK"]).repeat(4)}</tr>\n<tr><td>QC inspector name · sign</td>${"<td></td>".repeat(4)}</tr>\n</tbody></table>\n</section>`;
  });
  return doc(`Inspection Card · ${s.title} · Production Card No. ${f.card}`, NO2_INSPECTION, pages);
}

const ddMon = (d: string) => `${+d.slice(8)}${MON[+d.slice(5, 7) - 1]}`;
/** PDF names as the issued files: "1_Machine_Card_Skip_8_Card_No2", "Inspection_Card_Drawing_Conductor_28Nov-17Dec_Card_No2". */
export function no2File(m: Model, no: number, view: "machine" | "insp", name = "") {
  const { s } = sectionOf(m, no);
  const n = m.issue.cardNo ?? "–";
  if (view === "machine") return `${machineCards(m, no).findIndex((x) => x.name === name) + 1}_Machine_Card_${name.replaceAll(" ", "_")}_Card_No${n}`;
  return `Inspection_Card_${s.fileKey}_${ddMon(m.d0)}-${ddMon(m.periodEnd)}_Card_No${n}`;
}
