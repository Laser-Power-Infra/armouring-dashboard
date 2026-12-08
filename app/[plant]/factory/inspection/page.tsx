import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { VISIT_LABEL } from "@/lib/sales/inspection-docs";
import { loadInspectionDocs } from "@/lib/sales/inspection-data";
import { DocRulesForm } from "./rules-form";

export const metadata = { title: "Factory · Inspection documents" };
export const instant = false;

/** Every open ERP offer: its documents due before the inspection, packing list and inspection visit. */
export default async function InspectionPage({ params }: PageProps<"/[plant]/factory/inspection">) {
  await connection();
  const plant = await plantOf(params);
  const [{ rows, rules, rulesSaved, today }, me] = await Promise.all([loadInspectionDocs(dbFor(plant)), factoryMe()]);
  const columns: SortColumn[] = [
    { key: "offerNo", label: "Offer no.", kind: "text", href: `/${plant}/factory/inspection`, hrefKey: "offerNo" },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "owner", label: "Account holder", kind: "text", filter: true },
    { key: "contracts", label: "Contract / line", kind: "text" },
    { key: "inspectionOn", label: "Inspection date", kind: "date" },
    { key: "dueOn", label: `Documents due (${rules.docLeadDays} days before)`, kind: "date" },
    { key: "docState", label: "Documents", kind: "text", filter: true, tones: { Ready: "good", Due: "warning", Overdue: "critical" } },
    { key: "docsReady", label: "Ready", kind: "text" },
    { key: "missing", label: "Not ready", kind: "text" },
    { key: "packing", label: "Packing list (m)", kind: "text" },
    { key: "qtyOffered", label: "Offered", kind: "number", format: "num" },
    { key: "qtyBalance", label: "To inspect", kind: "number", format: "num" },
    { key: "visit", label: "Inspection", kind: "text", filter: true, tones: { "Inspection ongoing": "warning", "Inspection completed": "good", "Inspector did not come": "critical" } },
    { key: "report", label: "Report", kind: "text", filter: true, tones: { "Not received": "neutral", Received: "warning", Entered: "good" } },
  ];
  const tableRows = rows.map((r) => {
    const need = r.packing.reduce((a, p) => a + p.list.needM, 0);
    const entered = r.packing.reduce((a, p) => a + p.list.enteredM, 0);
    const auto = r.packing.reduce((a, p) => a + p.list.autoM, 0);
    return {
      key: r.offerNo,
      offerNo: r.offerNo,
      party: r.party,
      owner: r.owner,
      contracts: r.contracts.join(", "),
      inspectionOn: r.inspectionOn ?? "Not given",
      dueOn: r.docs.dueOn ?? "Not given",
      docState: r.docs.state,
      docsReady: `${rules.documents.length - r.docs.missing.length} of ${rules.documents.length}`,
      missing: r.docs.missing.join(", "),
      packing: `${int(entered)} entered${auto ? ` · ${int(auto)} at TP length` : ""} of ${int(need)}`,
      qtyOffered: r.qtyOffered,
      qtyBalance: r.qtyBalance,
      visit: r.visit ? VISIT_LABEL[r.visit.status] : "Not scheduled here",
      report: r.visit?.reportEnteredOn ? "Entered" : r.visit?.reportReceivedOn ? "Received" : "Not received",
    };
  });
  const overdue = rows.filter((r) => r.docs.state === "Overdue").length;
  return (
    <FactoryShell plant={plant} page="/inspection" title="Inspection documents" subtitle={`Every document an offer needs, ready ${rules.docLeadDays} days before its inspection date. The packing list is made on that last date: drum lengths entered stay, the rest is filled at the TP standard length (MC-stage BOM packing length). Today ${today}.`} wide>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Offers waiting for inspection" value={int(rows.length)} />
          <Stat label="Documents overdue" value={int(overdue)} tone={overdue ? "critical" : undefined} />
          <Stat label="Due in the next 3 days" value={int(rows.filter((r) => r.docs.state === "Due" && r.docs.daysLeft !== null && r.docs.daysLeft <= 3).length)} tone="warning" />
          <Stat label="Report not yet entered" value={int(rows.filter((r) => r.visit?.status === "completed" && !r.visit.reportEnteredOn).length)} />
        </div>
        <SortTable fit label="Offers" columns={columns} rows={tableRows} rowKey="key" defaultSort={{ key: "dueOn", dir: "asc" }} empty="No offer waiting for inspection." />
        <Panel id="rules" title="Documents each offer needs" subtitle={rulesSaved ? `Saved by ${rulesSaved.by ?? "–"}, ${dateTime(rulesSaved.at)} IST.` : "Not saved yet: the defaults apply."} glyph="list">
          <DocRulesForm rules={rules} canEdit={!!me?.can("rules")} />
        </Panel>
      </div>
    </FactoryShell>
  );
}
