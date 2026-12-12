import { connection } from "next/server";
import { plantWithTab } from "@/lib/plant-request";
import { DEMO_LABEL, PLANTS } from "@/lib/plants";
import { loadHtPlan } from "@/lib/dhulagori/ht-load";
import { HOLD_TEXT, HT_RULESET, HT_STAGES, STAGE_LABEL, type HtStage } from "@/lib/dhulagori/ht-rules";
import type { HtHeld, HtRow } from "@/lib/dhulagori/ht-plan";

// The printed Poly Park HT card (MD rules 11-Dec-26 I8 and 12-Dec-26 J5): only source values, fixed-formula numbers and fixed labels,
// fields joined with " · "; colours blue #1c3a6b and orange #c2410c only; the page number once at the top; the "For:"
// label and the ACTION REQUIRED box on every page. A printed card document: the one exception to the shared table.
export const metadata = { title: "HT plan card" };
export const instant = false;

const BLUE = "#1c3a6b";
const ORANGE = "#c2410c";
const ROWS_PER_PAGE = 26;
const km = (n: number) => n.toFixed(2);

type Page = { stage: HtStage; rows: HtRow[]; part: number; parts: number };

export default async function HtCardPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantWithTab(params, "/ht-plan");
  const { plan, pulledAt } = await loadHtPlan();
  if (!plan || !plan.rows.length) return <p style={{ padding: 24 }}>No HT plan to print.</p>;
  const pages: Page[] = HT_STAGES.flatMap((stage) => {
    const rows = plan.rows.filter((r) => r.stage === stage);
    const parts = Math.ceil(rows.length / ROWS_PER_PAGE);
    return Array.from({ length: parts }, (_, i) => ({ stage, rows: rows.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE), part: i + 1, parts }));
  });
  const heldBy = Map.groupBy(plan.held, (h) => h.stage);
  const demo = PLANTS[plant].status === "demo";

  return (
    <div className="ht-card" style={{ background: "#fff", color: "#000" }}>
      <style>{`
        .ht-card { font: 11px/1.35 Arial, sans-serif; }
        .ht-sheet { width: 277mm; min-height: 190mm; margin: 0 auto 8mm; padding: 6mm; box-sizing: border-box; border: 1px solid ${BLUE}; page-break-after: always; break-after: page; }
        .ht-sheet:last-child { page-break-after: auto; break-after: auto; }
        .ht-sheet table { width: 100%; border-collapse: collapse; }
        .ht-sheet th { background: ${BLUE}; color: #fff; text-align: left; padding: 2px 4px; font-weight: 600; }
        .ht-sheet td { border-bottom: 1px solid ${BLUE}; padding: 2px 4px; vertical-align: top; }
        .ht-sheet td.n { text-align: right; font-variant-numeric: tabular-nums; }
        @media print { @page { size: A4 landscape; margin: 8mm; } .ht-sheet { border: none; margin: 0; padding: 0; width: auto; } .topbar { display: none; } }
      `}</style>
      {pages.map((pg, i) => (
        <Sheet key={`${pg.stage}${pg.part}`} page={i + 1} of={pages.length} pg={pg} held={heldBy.get(pg.stage) ?? []} pulledAt={pulledAt} d0={plan.d0} demo={demo} />
      ))}
    </div>
  );
}

function Sheet({ page, of, pg, held, pulledAt, d0, demo }: { page: number; of: number; pg: Page; held: HtHeld[]; pulledAt: string | null; d0: string; demo: boolean }) {
  const machines = [...new Set(pg.rows.map((r) => r.machine))].join(" · ");
  const codes = [...Map.groupBy(held, (h) => h.code)].map(([code, hs]) => ({ code, orders: new Set(hs.map((h) => h.prodOrder)).size, left: hs.reduce((s, h) => s + h.left, 0), unit: hs[0].unit }));
  return (
    <section className="ht-sheet">
      <div style={{ display: "flex", justifyContent: "space-between", color: BLUE, fontWeight: 700 }}>
        <span>
          Page {page} of {of}
        </span>
        <span>{demo ? DEMO_LABEL : ""}</span>
      </div>
      <h1 style={{ color: BLUE, fontSize: 16, margin: "2mm 0" }}>
        Poly Park HT plan · {STAGE_LABEL[pg.stage]}
        {pg.parts > 1 ? ` · part ${pg.part} of ${pg.parts}` : ""}
      </h1>
      <p style={{ margin: "0 0 2mm" }}>
        <b style={{ color: BLUE }}>For:</b> {STAGE_LABEL[pg.stage]} · {machines}
      </p>
      <p style={{ margin: "0 0 2mm" }}>
        Day 0 · {d0} · SFG · {pulledAt ?? "–"} · {HT_RULESET}
      </p>
      <div style={{ border: `2px solid ${ORANGE}`, padding: "2mm", margin: "0 0 3mm" }}>
        <b style={{ color: ORANGE }}>ACTION REQUIRED</b>
        {codes.length ? (
          <ul style={{ margin: "1mm 0 0", paddingLeft: "5mm" }}>
            {codes.map((c) => (
              <li key={c.code}>
                {c.code} · {c.orders} orders · {km(c.left)} {c.unit} · {HOLD_TEXT[c.code] ?? "Not finished in the plan window"}
              </li>
            ))}
          </ul>
        ) : (
          <span> · None</span>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th>Day</th>
            <th>Machine</th>
            <th>Order</th>
            <th>Lot</th>
            <th>Party · Cable</th>
            <th>Plan</th>
            <th>Unit</th>
            <th>Rate / day</th>
            <th>% of day</th>
            <th>Feed from</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {pg.rows.map((r, i) => (
            <tr key={i}>
              <td>{r.day}</td>
              <td>{r.machine}</td>
              <td>{r.prodOrder}</td>
              <td>{r.lotNo}</td>
              <td>{[r.party, r.cable].filter((x) => x && x !== "–").join(" · ")}</td>
              <td className="n">{r.qty ? km(r.qty) : "–"}</td>
              <td>{r.unit}</td>
              <td className="n">{r.rate ?? "–"}</td>
              <td className="n">{Math.round(r.share * 100)}</td>
              <td>{r.feed}</td>
              <td style={r.labels.length ? { color: ORANGE } : undefined}>{r.labels.join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
