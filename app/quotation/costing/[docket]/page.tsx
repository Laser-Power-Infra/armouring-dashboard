import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { buttonClass } from "@/components/ui/button";
import { CostingInputsForm, ProfitLimitsForm, RunDraftButton, type CostingInputItem } from "@/components/tender/costing-forms";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { DESIGN_RATE_TAB, DRAFT_BANNER, priceListLayers, readTypedInputs, type Db } from "@/lib/tender/costing/run";
import { readBands } from "@/lib/tender/costing/profit-band";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";

export const metadata = { title: "Draft costing" };
export const instant = false;

/** laser-tender actions/costing.ts:42 getCostingInputs: the docket's live items with typed inputs, and the DAILY RM RATES names. */
async function costingInputs(d: Db, docket: string): Promise<{ items: CostingInputItem[]; rmNames: string[] }> {
  const rows = (await d.query(
    `SELECT id::text, propose_erp_item AS erp_item, unit, mfg_pct, prof_pct, intt_pct, insp_pct, ttr_charges_pct, firm_pct
       FROM enquiry_item WHERE docket_no = $1 AND deleted_at IS NULL ORDER BY id`, [docket])).rows;
  const typed = await readTypedInputs(d, rows.map((r) => r.id));
  const n = (v: unknown) => (v == null ? null : Number(v));
  const items: CostingInputItem[] = [];
  for (const r of rows) {
    items.push({ id: r.id, erp_item: r.erp_item, unit: r.unit, typed: typed.get(r.id) ?? null, listed: await priceListLayers(d, String(r.erp_item ?? "").split("@").pop()!.trim()),
      list_pct: { mfg: n(r.mfg_pct), prof: n(r.prof_pct), intt: n(r.intt_pct), insp: n(r.insp_pct), ttr: n(r.ttr_charges_pct), extra: n(r.firm_pct) } });
  }
  const rmNames = (await d.query("SELECT DISTINCT rm_name FROM rm_rate WHERE source_tab = $1 ORDER BY 1", [DESIGN_RATE_TAB])).rows.map((r) => r.rm_name as string);
  return { items, rmNames };
}

/** Draft costing of one docket (laser-tender app/costing/[docket]/page.tsx): revisions newest first, items with the VA band, notes, RM detail. */
export default async function CostingPage({ params }: { params: Promise<{ docket: string }> }) {
  await connection();
  const docket = decodeURIComponent((await params).docket).trim();
  const user = await requireFlowUser(`/quotation/costing/${encodeURIComponent(docket)}`);
  if (!can(user, "view.costing")) notFound();
  const isAdmin = can(user, "edit.settings");
  const d = prismaDb(db);
  const [runs, bands, inputs] = await Promise.all([
    d.query("SELECT id::text, revision FROM costing_run WHERE docket_no = $1 ORDER BY revision DESC", [docket]).then((r) => r.rows as { id: string; revision: number }[]),
    readBands(d),
    isAdmin ? costingInputs(d, docket) : null,
  ]);
  const table = (name: "tq-costing-runs" | "tq-costing-items" | "tq-costing-notes" | "tq-costing-rm") =>
    <ServerTable name={name} machineCode="FLOW" plant="kgp" scopeKey={docket} />;

  return (
    <FlowFrame>
      <FlowPage title={`Draft costing · ${docket}`} back={{ href: "/quotation/cost-sheet", label: "Cost calculation sheet" }}
        subtitle="Claude's draft costing of the docket, revision by revision, for Touhid's review."
        actions={isAdmin ? <RunDraftButton docket={docket} /> : undefined}>
        <p role="alert" className="rounded-control border border-critical bg-critical-bg px-4 py-3 text-body font-semibold text-critical">{DRAFT_BANNER}</p>
        {runs.length === 0 && <p className="text-body text-ink-2">No costing run for this docket yet.</p>}
        <Panel title="Revisions" subtitle="Newest first. Excel: the costing template layout with live formulas, plus the warnings and RM detail."
          aside={runs.map((r) => <a key={r.id} className={buttonClass("secondary")} href={`/api/costing-run/${r.id}/xlsx`} download>Excel rev {r.revision}</a>)}>
          {table("tq-costing-runs")}
        </Panel>
        <Panel title="Items" subtitle={`VA = MFG % + PROF % (+ approved special VA %): ${Math.round(bands.green * 1e4) / 100}% and up OK, ${Math.round(bands.amber * 1e4) / 100}% up to that Puja review, below MD approval (MD to confirm).`}>
          {table("tq-costing-items")}
        </Panel>
        <Panel title="BOM match and warnings">{table("tq-costing-notes")}</Panel>
        <Panel title="RM detail">{table("tq-costing-rm")}</Panel>
        {isAdmin && inputs && inputs.items.length > 0 && (
          <Panel title="Costing inputs" subtitle="Per item: layer weights (kg/km, DAILY RM RATES names), % overrides and drum cost per km, as Touhid types them in his sheets. Admin only.">
            <CostingInputsForm docket={docket} items={inputs.items} rmNames={inputs.rmNames} />
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Profit limits (VA = MFG + PROF, MD to confirm)" subtitle="The same limits Business Flow uses (setting flow_rules). Admin only.">
            <ProfitLimitsForm docket={docket} green={bands.green} amber={bands.amber} />
          </Panel>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
