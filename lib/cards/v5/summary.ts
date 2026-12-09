// Card 1 of 8 – Summary, in the Card No. 3 layout (1_KGP_Summary_Card_No3, 08-Dec-26): tiles and actions on page 1,
// then the parts of the card, what is not planned, the values to confirm and the sources.
import { dMon, esc, TO_CONFIRM, type Action } from "./html.ts";
import type { Model } from "./model.ts";
import { actionPanel, actionRef, b, chunk, doc, h2, sub, table, td, tiles, tr, type Col, type PageHead } from "./no3.ts";

/** Rows on page 2 (parts + not planned + to confirm) before the to-confirm table goes on to the next page. */
const PAGE2_ROWS = 17;
const CONFIRM_ROWS = 24;
/** A to-confirm row with no machine is about the order alone. */
const noMachine = (s: string) => !s || s === "–";

/** The "For:" bar of the two management cards: the person responsible for the card (R2 owner CARD_RESPONSIBLE). */
export const responsible = (m: Model) => `Responsible: ${m.owner("CARD_RESPONSIBLE")}`;

export function renderSummary(m: Model): string {
  const { counts: c, machines, d } = m;
  // MD 27-Nov: a job not in the ERP BOM is only a disclaimer on the summary, not a BOM change to confirm.
  const confirm = d.toConfirm.filter((t) => t.field !== "BOM");
  const noBom = d.toConfirm.filter((t) => t.field === "BOM");
  const parts = 3 + d.r2.sections.length;
  const slowest = machines.find((mv) => mv.name === m.bottleneck);

  const tileRows =
    tiles([
      { lab: "Period from", val: dMon(m.d0) },
      { lab: "Period to", val: dMon(m.periodEnd) },
      { lab: "Days", val: String(m.nDays) },
      { lab: "Data as of", val: m.asOf ?? TO_CONFIRM, sub: "SFG · Club & Run" },
      { lab: "Card parts", val: String(parts), sub: "files" },
      { lab: "Machines working", val: String(c.working), sub: `of ${machines.length}` },
      { lab: "Job lines", val: String(c.n), sub: "checked" },
    ]) +
    tiles([
      { lab: "Feed in stock", val: String(c.s), sub: "lines" },
      { lab: "Feed from previous machine", val: String(c.n - c.s - c.missing), sub: "lines · ≥ 1 day ahead" },
      { lab: "Feed missing", val: String(c.missing), sub: "lines" },
      { lab: "Slowest step", val: m.bottleneck ?? TO_CONFIRM, sub: slowest ? `${slowest.workingDays} working days` : "" },
      { lab: "ACSR FG drum lines", val: String(c.drumLines), sub: c.drumMachines.join(" · ") || "–" },
      { lab: "Not planned", val: String(d.notPlanned.length), sub: "order groups" },
      { lab: "To confirm", val: String(confirm.length), sub: "items" },
    ]);

  const actions: Action[] = [
    ...confirm.map((t) => ({ item: [t.machine, t.orderRef].filter((x) => !noMachine(x)).join(" · "), action: `${m.actionLabel("CONFIRM")} · ${t.field} · ${t.valueUsed}`, who: t.who, by: m.byTime })),
    // A card still under review is approved before it is issued.
    ...(m.issue.review ? [{ item: `Production Card No. ${m.issue.cardNo ?? "–"}`, action: m.actionLabel("REVIEW_ISSUE"), who: m.owner("REVIEW_ISSUE"), by: m.byTime }] : []),
  ];

  const num = (n: number) => td(String(n), "r");
  const partRows = [
    tr([td(b("Summary")), td(esc(m.label("for:Summary", TO_CONFIRM))), td(""), td(""), td(""), td("")]),
    tr([td(b("All machines at a glance")), td(esc(m.label("for:All machines at a glance", TO_CONFIRM))), td(""), td(""), td(""), td("")]),
    tr([td(b("Raw Material Issue")), td(esc(m.label("for:Raw material", m.owner("RM_ISSUE")))), td(""), td(""), td(""), td("")]),
    ...d.r2.sections.map((s) => {
      const ms = machines.filter((mv) => mv.section === s.section);
      const working = ms.filter((mv) => mv.workingDays > 0);
      return tr([td(b(s.title)), td(esc(m.label(`for:${s.section}`, s.head))), num(ms.length), num(working.length), num(ms.reduce((n, mv) => n + mv.jobLines, 0)), td(esc(working.map((mv) => mv.name).join(", ")))]);
    }),
  ];
  const partsTable = table([{ head: "Part", w: 14.6 }, { head: "For", w: 17.4 }, { head: "Machines", w: 6, cls: "c" }, { head: "Working", w: 5.2 }, { head: "Job lines", w: 5.6, cls: "c" }, { head: "Working machines", w: 51.2 }], partRows);

  const reason = (code: string | null, cr: number | null, sfg: number | null) => {
    const text = code ? d.r2.reasons.get(code) : null;
    return text ? esc(text.replace("{crQty}", cr == null ? TO_CONFIRM : cr.toFixed(1)).replace("{sfgQty}", String(sfg ?? 0))) : b(TO_CONFIRM, "co");
  };
  const dash = (n: number) => [tr(Array.from({ length: n }, () => td("–")))];
  const notPlanned = table(
    [{ head: "Customer", w: 18.2 }, { head: "Orders", w: 36.3 }, { head: "Lot", w: 8 }, { head: "Reason code", w: 37.5 }],
    d.notPlanned.length ? d.notPlanned.map((n) => tr([td(esc(n.customer)), td(esc(n.orders)), td(esc(n.lot)), td(reason(n.reasonCode, n.crQty, n.sfgQty))])) : dash(4),
  );

  const CONFIRM_COLS: Col[] = [{ head: "#", w: 3 }, { head: "Machine / order", w: 10.7 }, { head: "Item", w: 41.6 }, { head: "Field", w: 14 }, { head: "Value used", w: 23.6 }, { head: "Who", w: 7.1 }];
  const confirmRows = confirm.map((t, i) =>
    // No machine: the order stands in the first column and what it is about in the second, as the issued card prints it.
    tr([td(String(i + 1)), ...(noMachine(t.machine) ? [t.orderRef.split(" · ")[0], t.orderRef.split(" · ").slice(1).join(" · ")] : [t.machine, t.orderRef]).map((x) => td(esc(x))), td(esc(t.field)), td(esc(t.valueUsed)), td(esc(t.who))]),
  );
  const first = Math.max(2, PAGE2_ROWS - partRows.length - Math.max(1, d.notPlanned.length));
  const rest = chunk(confirmRows.slice(first), CONFIRM_ROWS);
  const confirmTitle = "To confirm – values used on this card";
  const bomNote = noBom.length ? sub(`Note: not in ERP BOM, so material for these jobs is not counted: ${noBom.map((t) => `${t.machine} · ${t.orderRef}`).join("; ")}`) : "";

  const at = (v: string | null) => (v ? esc(v) : b(TO_CONFIRM, "co"));
  const sources = table(
    [{ head: "Source", w: 45.1 }, { head: "Used for", w: 39.6 }, { head: "Read at", w: 15.3 }],
    [
      ["SFG dashboard (ERP)", "Order balances – written to Club & Run Orders", at(d.readAt.sfg)],
      ["Club & Run sheet – Lots", "Approved lots · run order", at(d.readAt.club)],
      ["KHG Machines to Run Daily", "Men per shift", at(d.readAt.men)],
      ["SFG dashboard – BOM", "Material kg per km", at(d.readAt.bom)],
      // The read time of the drum sheet is not stored with an issue.
      ["RAW MATERIALS REQUIREMENT sheet", "ACSR FG drum size · m per drum", at(null)],
      [`KGP card rule set ${d.r2.version}`, "Machines · rates · planning logic", "–"],
    ].map(([s, u, a]) => tr([td(esc(s)), td(esc(u)), td(a)])),
  );

  const head: PageHead = { left: "Summary", forWho: responsible(m), title: "Summary", label: m.label("page:Summary") };
  return doc(m, `Summary – Production Card No. ${m.issue.cardNo ?? "–"}`, head, [
    tileRows + actionPanel(actions),
    actionRef(1) + h2("Parts of this card") + partsTable + h2("Not planned on this card") + notPlanned + h2(confirmTitle) + table(CONFIRM_COLS, confirmRows.length ? confirmRows.slice(0, first) : dash(6)) + (confirmRows.length > first ? "" : bomNote),
    ...rest.map((rows, i) => actionRef(1) + (rows.length ? h2(`${confirmTitle} (continued)`) + table(CONFIRM_COLS, rows) : "") + (i === rest.length - 1 ? (confirmRows.length > first ? bomNote : "") + h2("Sources") + sources : "")),
  ]);
}
