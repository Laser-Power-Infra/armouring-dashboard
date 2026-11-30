// Card 1 of 8 – Summary (1_Summary_Developer_Guide_v1.md, sections 4 and 5).
import { actbox, dMonY, doc, esc, h3, kv, orTbc, table, tag, tr } from "./html.ts";
import type { Model } from "./model.ts";

export function renderSummary(m: Model): string {
  const { counts: c, machines, period, d } = m;
  // MD 27-Nov: a job not in the ERP BOM is only a disclaimer on the summary, not a BOM change to confirm.
  const confirm = d.toConfirm.filter((t) => t.field !== "BOM");
  const noBom = d.toConfirm.filter((t) => t.field === "BOM");
  const tile = (label: string, value: string, sub: string, att: boolean) => `<div class='tile ${att ? "att" : ""}'><b>${esc(label)}</b><span>${esc(value)}</span><i>${esc(sub)}</i></div>`;
  const tiles = `<div class=tiles data-section='tiles'>${[
    tile("Machines working", String(c.working), `of ${machines.length}`, false),
    tile("Job lines", String(c.n), "checked", false),
    tile("Feed in stock / store", String(c.s), "lines", false),
    tile("Feed from previous machine", String(c.n - c.s), "lines · ≥ 1 day ahead", false),
    tile("Same day", String(c.sameDay), "lines", c.sameDay > 0),
    tile("Feed missing", String(c.missing), "lines", c.missing > 0),
    tile("Bottleneck", m.bottleneck ?? "to confirm", "decides finish date", true),
    tile("ACSR FG drum lines", String(c.drumLines), c.drumMachines.join(" · ") || "–", true),
    tile("Not planned", String(d.notPlanned.length), "order groups", true),
    tile("To confirm", String(confirm.length), "items", true),
    tile("Sections", String(d.r2.sections.length), "section cards", false),
    tile("Machines", String(machines.length), "on card", false),
  ].join("")}</div>`;

  const actions = confirm.map((t) => ({ item: `${t.machine} · ${t.orderRef} · ${t.field}`, action: m.actionLabel("CONFIRM"), who: t.who, by: m.byTime }));

  const sections = table(
    "sections",
    "Sections",
    [{ head: "Section" }, { head: "Machines", cls: "n" }, { head: "Working", cls: "n" }, { head: "Job lines", cls: "n" }, { head: "Working machines" }],
    `<tbody>${d.r2.sections
      .map((s) => {
        const ms = machines.filter((mv) => mv.section === s.section);
        const working = ms.filter((mv) => mv.workingDays > 0);
        return tr([
          [`<b>${esc(s.section)}</b>`], [String(ms.length), "n"], [String(working.length), "n"], [String(ms.reduce((n, mv) => n + mv.jobLines, 0)), "n"],
          [working.map((mv) => `<span class='${mv.name === m.bottleneck ? "att" : ""}'>${esc(mv.name)}</span>`).join(", ")],
        ]);
      })
      .join("")}</tbody>`,
  );

  const reason = (code: string | null, cr: number | null, sfg: number | null) => {
    const text = code ? d.r2.reasons.get(code) : null;
    if (!text) return `<span class=att>to confirm</span>`;
    return tag(text.replace("{crQty}", cr == null ? "to confirm" : cr.toFixed(1)).replace("{sfgQty}", String(sfg ?? 0)), "s");
  };
  const notPlanned = table(
    "not-planned",
    "Not planned",
    [{ head: "Customer" }, { head: "Orders" }, { head: "Lot" }, { head: "Reason code" }],
    `<tbody>${d.notPlanned.map((n) => tr([[esc(n.customer)], [esc(n.orders)], [esc(n.lot)], [reason(n.reasonCode, n.crQty, n.sfgQty)]])).join("") || tr([["–"], ["–"], ["–"], ["–"]])}</tbody>`,
  );

  const toConfirm = table(
    "to-confirm",
    "To confirm",
    [{ head: "No.", cls: "n" }, { head: "Machine" }, { head: "Order / size" }, { head: "Field" }, { head: "Value used" }, { head: "Who" }],
    `<tbody>${confirm.map((t, i) => tr([[String(i + 1), "n"], [esc(t.machine)], [esc(t.orderRef)], [esc(t.field)], [esc(t.valueUsed)], [esc(t.who)]])).join("") || tr([["–", "n"], ["–"], ["–"], ["–"], ["–"], ["–"]])}</tbody>`,
  );

  const bomNote = noBom.length
    ? `<p data-section='bom-note'><b>Note:</b> not in ERP BOM, so material for these jobs is not counted: ${esc(noBom.map((t) => `${t.machine} · ${t.orderRef}`).join("; "))}</p>`
    : "";

  const sources = table(
    "sources",
    "Sources",
    [{ head: "Source" }, { head: "Used for" }, { head: "Read at" }],
    `<tbody>${(
      [
        ["SFG dashboard", "Order balances", d.readAt.sfg],
        ["Club & Run sheet", "Approved lots · run order", d.readAt.club],
        ["KHG Machines to Run Daily", "Men per shift", d.readAt.men],
        ["ERP BOM (SFG dashboard)", "Material kg per km", d.readAt.bom],
      ] as const
    )
      .map(([s, u, at]) => tr([[esc(s)], [esc(u)], [orTbc(at)]]))
      .join("")}</tbody>`,
  );

  const fields = kv("fields", [
    ["Period from", esc(dMonY(period.from))], ["Period to", esc(dMonY(period.to))], ["Days", String(period.days)], ["Data as of", orTbc(m.asOf)], ["Card", "Summary"], ["Cards in issue", "8"],
  ]);

  return doc("Summary", m.issue.cardNo, m.issue.review, m.watermark, [
    {
      title: "Summary",
      label: m.label("page:Summary"),
      body: fields + tiles + actbox(actions) + h3("Sections") + sections + h3("Not planned on this card") + notPlanned + h3("To confirm – values used on this card") + toConfirm + bomNote + h3("Sources") + sources,
    },
  ]);
}
