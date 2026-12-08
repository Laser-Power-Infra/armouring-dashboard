import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Badge, Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { dateTime, int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";
import { VISIT_LABEL } from "@/lib/sales/inspection-docs";
import { loadInspectionDocs } from "@/lib/sales/inspection-data";
import { whatsappLink } from "@/lib/sales/offer-plan";
import { DocsChecklist, DrumEntry, VisitControls } from "../parts";

export const metadata = { title: "Factory · Inspection documents" };
export const instant = false;

/** One offer: documents, packing list per line, and the inspection visit with messages for the client. */
export default async function OfferInspectionPage({ params }: PageProps<"/[plant]/factory/inspection/[offer]">) {
  await connection();
  const plant = await plantOf(params);
  const offerNo = decodeURIComponent((await params).offer);
  const [{ rows, rules }, me] = await Promise.all([loadInspectionDocs(dbFor(plant), offerNo), factoryMe()]);
  const r = rows[0];
  if (!r) notFound();
  const canEdit = !!me?.can("inspdocs");
  const ref = `our offer ${r.offerNo} (${r.contracts.join(", ")})`;
  const ongoing = `Dear Sir/Madam, inspection against ${ref} is in progress today at our works. We will inform you once it is completed.`;
  const done = `Dear Sir/Madam, inspection against ${ref} is completed. The inspection report will follow.`;
  return (
    <FactoryShell plant={plant} page="/inspection" title={`Offer ${r.offerNo}`} subtitle={`${r.party ?? "–"} · ${r.contracts.join(", ")} · account holder ${r.owner ?? "–"}`} back={{ href: `/${plant}/factory/inspection`, label: "Inspection documents" }} wide>
      <div className="space-y-6">
        <Panel id="docs" title="Documents" subtitle={`Inspection date ${r.inspectionOn ?? "not given"} · documents due ${r.docs.dueOn ?? "–"} (${rules.docLeadDays} days before).`} glyph="list">
          <div className="mb-3">
            <Badge tone={r.docs.state === "Ready" ? "good" : r.docs.state === "Overdue" ? "critical" : "warning"}>{r.docs.state === "Ready" ? "All documents ready" : r.docs.state === "Overdue" ? "Overdue" : `Due in ${r.docs.daysLeft ?? "–"} days`}</Badge>
          </div>
          <DocsChecklist offerNo={r.offerNo} documents={rules.documents} ready={r.readyDocs} canEdit={canEdit} />
        </Panel>
        <Panel id="packing" title="Packing list" subtitle={`Made on ${r.docs.dueOn ?? "the last date"}: drum lengths entered stay; the rest is filled at the TP standard length.`} glyph="list">
          <div className="space-y-6">
            {r.packing.map((p) => (
              <div key={p.offerSlno} className="space-y-2">
                <h3 className="text-label font-medium text-ink">
                  Line {p.offerSlno} · {p.item} · offered {p.qty} {p.um ?? ""} · TP standard length {p.tpLengthM ? `${int(p.tpLengthM)} m` : "not in the MC-stage BOM"}
                </h3>
                <table className="w-full max-w-2xl text-label">
                  <thead>
                    <tr className="text-left text-ink-2"><th className="py-1">Drum</th><th className="py-1 text-right">Length (m)</th><th className="py-1 pl-4">From</th></tr>
                  </thead>
                  <tbody>
                    {p.list.drums.map((d) => (
                      <tr key={d.drumNo} className="border-t border-line-2">
                        <td className="py-1">{d.drumNo}</td>
                        <td className="num py-1 text-right">{int(d.lengthM)}</td>
                        <td className="py-1 pl-4">{d.source === "entered" ? "Cut length entered" : "TP standard length (auto)"}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-line font-medium">
                      <td className="py-1">Total</td>
                      <td className="num py-1 text-right">{int(p.list.enteredM + p.list.autoM)} of {int(p.list.needM)}</td>
                      <td className="py-1 pl-4">{p.list.leftM > 0.5 ? `${int(p.list.leftM)} m still to enter${p.list.generated ? "" : ` (filled at TP length on ${r.docs.dueOn ?? "the last date"})`}` : "Complete"}</td>
                    </tr>
                  </tbody>
                </table>
                {p.list.note && <p className="text-caption text-warning">{p.list.note}</p>}
                <DrumEntry offerNo={r.offerNo} offerSlno={p.offerSlno} drums={p.enteredDrums} canEdit={canEdit} />
              </div>
            ))}
          </div>
        </Panel>
        <Panel id="visit" title="Inspection" subtitle={r.visit ? `${VISIT_LABEL[r.visit.status]} · scheduled ${r.visit.scheduledOn}${r.visit.note ? ` · ${r.visit.note}` : ""} · last change by ${r.visit.by}, ${dateTime(r.visit.at)} IST` : `Not recorded yet · proposed in the ERP for ${r.proposed ?? "–"}`} glyph="list">
          <VisitControls offerNo={r.offerNo} status={r.visit?.status ?? null} scheduledOn={r.visit?.scheduledOn ?? r.inspectionOn} reportReceivedOn={r.visit?.reportReceivedOn ?? null} reportEnteredOn={r.visit?.reportEnteredOn ?? null} canEdit={canEdit} />
          <div className="mt-4 space-y-1 text-label">
            <p className="text-ink-2">Message the client (WhatsApp opens with the text; pick the client contact and press send):</p>
            <a className="mr-4 font-medium text-primary hover:underline" href={whatsappLink(null, ongoing)} target="_blank" rel="noreferrer">Inspection ongoing</a>
            <a className="font-medium text-primary hover:underline" href={whatsappLink(null, done)} target="_blank" rel="noreferrer">Inspection completed</a>
          </div>
        </Panel>
      </div>
    </FactoryShell>
  );
}
