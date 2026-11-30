// Card 3, Raw material issue plan (3_Raw_Material_Developer_Guide_v1.md, sections 4–5).
import { actbox, BOX, dddDMon, dMon, dMonY, doc, esc, h3, kg, kv, table, tag, orTbc } from "./html.ts";
import type { Model } from "./model.ts";

export function renderRaw(m: Model): string {
  const total = new Map<string, number>();
  const byMachine = new Map<string, Map<string, number>>();
  const byDay = new Map<string, Map<string, { kg: number; machines: Set<string> }>>();
  for (const j of m.d.jobs) {
    if (j.qty <= 0) continue;
    for (const { material, kg: k } of j.materials ?? []) {
      total.set(material, (total.get(material) ?? 0) + k);
      const mm = byMachine.get(material) ?? byMachine.set(material, new Map()).get(material)!;
      mm.set(j.machine, (mm.get(j.machine) ?? 0) + k);
      const day = byDay.get(j.day) ?? byDay.set(j.day, new Map()).get(j.day)!;
      const x = day.get(material) ?? day.set(material, { kg: 0, machines: new Set() }).get(material)!;
      x.kg += k;
      x.machines.add(j.machine);
    }
  }
  const dates = [...byDay.keys()].sort();
  const first = dates[0];
  const byTime = m.label("format:actionByTime", "08:00");
  const who = m.owner("RM_ISSUE");
  // Machines A→Z by plain code-point order, as the template ("Skip (12+7)-2" before "Skip 10" before "Skip 8").
  const az = (list: Iterable<string>) => [...list].sort();
  const tags = (list: Iterable<string>) => az(list).map((x) => tag(x)).join(" ");

  const fields = kv("fields", [
    ["Period from", esc(dMonY(m.period.from))],
    ["Period to", esc(dMonY(m.period.to))],
    ["Days", String(m.period.days)],
    ["Data as of", orTbc(m.asOf)],
    ["Materials", String(total.size)],
    ["Issue time", "Morning of date · D + N"],
    ["Qty basis", "Planned km × ERP BOM kg/km"],
    ["Stock check", "KGP RM Control"],
    ["Shortage to", "KGP RM Requisition"],
    ["Issue dates", String(dates.length)],
  ]);
  const actions = actbox([
    { item: `Issue · ${first ? dddDMon(first) : "–"}`, action: m.actionLabel("RM_ISSUE_FIRST"), who, by: first ? `${dMon(first)} ${byTime}` : "–" },
    { item: "Daily issue · date blocks below", action: m.actionLabel("RM_ISSUE_DAILY"), who, by: `Each date ${byTime}` },
  ]);
  const totals = [...total].sort((a, b) => b[1] - a[1]);
  const totalBody = `<tbody>${totals
    .map(([mat, k]) => {
      const mm = byMachine.get(mat)!;
      return `<tr><td class=''>${esc(mat)}</td><td class='n'><b>${kg(k)}</b></td><td class=''>${az(mm.keys()).map((x) => tag(`${x} ${kg(mm.get(x)!)}`)).join(" ")}</td></tr>`;
    })
    .join("")}</tbody>`;
  const dateBody = dates
    .map((d, i) => {
      const rows = [...byDay.get(d)!].sort((a, b) => b[1].kg - a[1].kg);
      return `<tbody class='blk${i % 2 === 0 ? " alt" : ""}'>${rows
        .map(([mat, x], r) => `<tr><td>${r === 0 ? `<b>${esc(dddDMon(d))}</b>` : ""}</td><td>${esc(mat)}</td><td class=n><b>${kg(x.kg)}</b></td><td>${tags(x.machines)}</td><td class=done>${BOX}</td></tr>`)
        .join("")}</tbody>`;
    })
    .join("");

  const body =
    fields + actions +
    h3("Total for the card period") +
    table("rm-total", "Raw material · Total", [{ head: "Material" }, { head: "Total kg", cls: "n" }, { head: "Machine · kg" }], totalBody) +
    h3("Date by date") +
    table("rm-by-date", "Raw material · Date by date", [{ head: "Date", style: "width:11%" }, { head: "Material" }, { head: "kg", cls: "n", style: "width:9%" }, { head: "To machine" }, { head: "Done" }], dateBody);

  return doc("Raw material", m.issue.cardNo, m.issue.review, m.watermark, [{ title: "Raw material issue plan", label: m.label("page:Raw material"), body }]);
}
