// Inspection documents page data: open ERP offers (and offers whose report is not yet entered), with their documents,
// packing lists and inspection visit. Server only.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { plantToday } from "../club/load.ts";
import { partyOrProject } from "./offer-plan.ts";
import { docRulesFrom, docStatus, INSPECTION_DOCS_KEY, packingList, type VisitStatus } from "./inspection-docs.ts";

const EPS = 1e-6;
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function loadInspectionDocs(db: PrismaClient, onlyOffer?: string) {
  const today = plantToday();
  const where = onlyOffer ? { offerNo: onlyOffer } : undefined;
  const [offers, saved, ready, drums, visits] = await Promise.all([
    db.salesOffer.findMany({ where, orderBy: [{ offerNo: "asc" }, { slno: "asc" }] }),
    db.setting.findUnique({ where: { key: INSPECTION_DOCS_KEY } }),
    db.inspectionDocReady.findMany({ where }),
    db.packingDrum.findMany({ where, orderBy: [{ offerSlno: "asc" }, { id: "asc" }] }),
    db.inspectionVisit.findMany({ where }),
  ]);
  const rules = docRulesFrom(saved?.value);
  const visitOf = new Map(visits.map((v) => [v.offerNo, v]));
  const byOffer = new Map<string, typeof offers>();
  for (const o of offers) byOffer.set(o.offerNo, [...(byOffer.get(o.offerNo) ?? []), o]);
  const keep = [...byOffer].filter(([no, ls]) => onlyOffer || ls.some((l) => l.qtyBalance > EPS) || (visitOf.has(no) && !visitOf.get(no)!.reportEnteredOn));
  const contractNos = [...new Set(keep.flatMap(([, ls]) => ls.map((l) => l.contractNo).filter((c): c is string => !!c)))];
  const [lines, boms] = await Promise.all([
    db.salesContractLine.findMany({ where: { contractNo: { in: contractNos } }, select: { contractNo: true, slno: true, party: true, poNo: true, owner: true, itemName: true, um: true } }),
    db.mcBom.findMany({ where: { contractNo: { in: contractNos } }, select: { contractNo: true, itemCode: true, packingM: true } }),
  ]);
  const lineOf = new Map(lines.map((l) => [`${l.contractNo}_${l.slno}`, l]));
  const headOf = new Map(lines.map((l) => [l.contractNo, l]));
  const tpOf = new Map(boms.map((b) => [`${b.contractNo}|${b.itemCode}`, b.packingM]));

  const rows = keep.map(([offerNo, ls]) => {
    const visit = visitOf.get(offerNo);
    const proposed = ls.map((l) => ymd(l.proposeDate)).filter((d): d is string => !!d).sort()[0] ?? null;
    const inspectionOn = ymd(visit?.scheduledOn) ?? proposed;
    const marks = new Set(ready.filter((r) => r.offerNo === offerNo).map((r) => r.doc));
    const docs = docStatus(inspectionOn, today, rules, marks);
    const head = ls[0].contractNo ? headOf.get(ls[0].contractNo) : undefined;
    const packing = ls.map((l) => {
      const cl = l.contractNo && l.contractSlno !== null ? lineOf.get(`${l.contractNo}_${l.contractSlno}`) : undefined;
      const mine = drums.filter((d) => d.offerNo === offerNo && d.offerSlno === l.slno);
      const tp = l.contractNo ? (tpOf.get(`${l.contractNo}|${l.itemCode}`) ?? null) : null;
      return {
        offerSlno: l.slno, contractNo: l.contractNo, contractSlno: l.contractSlno, item: cl?.itemName ?? l.itemCode, um: cl?.um ?? null, qty: l.qtyOffered, tpLengthM: tp,
        enteredDrums: mine.map((d) => ({ id: d.id, drumNo: d.drumNo, lengthM: d.lengthM, by: d.enteredBy })),
        list: packingList(l.qtyOffered, cl?.um ?? null, mine, tp, !!docs.dueOn && today >= docs.dueOn),
      };
    });
    return {
      offerNo,
      offerDate: ymd(ls[0].offerDate),
      contracts: [...new Set(ls.map((l) => (l.contractNo ? `${l.contractNo}${l.contractSlno !== null ? ` / ${l.contractSlno}` : ""}` : l.mcNo ?? "–")))],
      party: partyOrProject(head?.party ?? null, head?.poNo ?? null),
      owner: head?.owner ?? null,
      qtyOffered: ls.reduce((a, l) => a + l.qtyOffered, 0),
      qtyBalance: ls.reduce((a, l) => a + l.qtyBalance, 0),
      proposed,
      inspectionOn,
      docs,
      readyDocs: [...marks],
      packing,
      visit: visit
        ? { status: visit.status as VisitStatus, scheduledOn: ymd(visit.scheduledOn), note: visit.note, startedAt: visit.startedAt, completedAt: visit.completedAt, reportReceivedOn: ymd(visit.reportReceivedOn), reportEnteredOn: ymd(visit.reportEnteredOn), by: visit.updatedBy, at: visit.updatedAt }
        : null,
    };
  });
  return { rows, rules, rulesSaved: saved ? { by: saved.updatedBy, at: saved.updatedAt } : null, today };
}
