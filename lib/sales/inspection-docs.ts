// Inspection documents for each ERP offer: every document the contract needs, ready a set number of days (default 4)
// before the inspection date; the packing list made on that last date from the drum lengths entered, with drums not
// entered filled at the TP standard length (MC-stage BOM packing length); and the inspection visit. Pure: no db here.

export const INSPECTION_DOCS_KEY = "inspection_docs_rules";
export type DocRules = { docLeadDays: number; documents: string[] };
export const DEFAULT_DOC_RULES: DocRules = {
  docLeadDays: 4,
  documents: ["Packing list", "Inspection / test report", "Raw material test certificates (TC)", "Conductor test report", "Test equipment calibration certificates"],
};

export function docRulesFrom(v: unknown): DocRules {
  const o = (v && typeof v === "object" ? v : {}) as Partial<DocRules>;
  const days = Number.isInteger(o.docLeadDays) && o.docLeadDays! >= 0 && o.docLeadDays! <= 30 ? o.docLeadDays! : DEFAULT_DOC_RULES.docLeadDays;
  const docs = Array.isArray(o.documents) ? [...new Set(o.documents.filter((d): d is string => typeof d === "string" && !!d.trim()).map((d) => d.trim()))] : [];
  return { docLeadDays: days, documents: docs.length ? docs : DEFAULT_DOC_RULES.documents };
}

const DAY = 86_400_000;
export const addDays = (ymd: string, n: number) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);

export type DocState = "Ready" | "Due" | "Overdue";
/** Documents due date and state: Ready when every document is marked; else Due, or Overdue once the due date is here. */
export function docStatus(inspectionOn: string | null, today: string, rules: DocRules, ready: Set<string>): { dueOn: string | null; missing: string[]; state: DocState; daysLeft: number | null } {
  const missing = rules.documents.filter((d) => !ready.has(d));
  const dueOn = inspectionOn ? addDays(inspectionOn, -rules.docLeadDays) : null;
  const daysLeft = dueOn ? Math.round((new Date(`${dueOn}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / DAY) : null;
  return { dueOn, missing, state: !missing.length ? "Ready" : daysLeft !== null && daysLeft <= 0 ? "Overdue" : "Due", daysLeft };
}

export type PackingDrumRow = { drumNo: string; lengthM: number; source: "entered" | "TP standard length" };
export type PackingList = { needM: number; enteredM: number; autoM: number; leftM: number; drums: PackingDrumRow[]; generated: boolean; note: string | null };

/**
 * An offer line's packing list. Lengths entered stay. On or after the last date (documents due), what is not entered is
 * filled with drums of the TP standard length, the last drum taking the remainder. Before it, the rest shows as to enter.
 */
export function packingList(qty: number, um: string | null, entered: { drumNo: string; lengthM: number }[], tpLengthM: number | null, generate: boolean): PackingList {
  const byKm = (um ?? "KM").toUpperCase() === "KM";
  const needM = Math.round((byKm ? qty * 1000 : qty) * 100) / 100;
  const drums: PackingDrumRow[] = entered.map((d) => ({ ...d, source: "entered" as const }));
  const enteredM = entered.reduce((a, d) => a + d.lengthM, 0);
  let rest = Math.max(0, needM - enteredM);
  let autoM = 0;
  let note: string | null = null;
  if (!byKm) note = `Sold by ${um}: lengths are not filled automatically`;
  else if (generate && rest > 0.5) {
    if (!tpLengthM || tpLengthM <= 0) note = "No TP standard length in the MC-stage BOM: enter the drum lengths";
    else {
      for (let i = 1; rest > 0.5; i++) {
        const len = Math.min(tpLengthM, Math.round(rest * 100) / 100);
        drums.push({ drumNo: `TP-${i}`, lengthM: len, source: "TP standard length" });
        autoM += len;
        rest -= len;
      }
    }
  }
  return { needM, enteredM, autoM, leftM: Math.max(0, needM - enteredM - autoM), drums, generated: generate, note };
}

export const VISIT_LABEL = { scheduled: "Scheduled", ongoing: "Inspection ongoing", completed: "Inspection completed", "not came": "Inspector did not come" } as const;
export type VisitStatus = keyof typeof VISIT_LABEL;
export const isVisitStatus = (s: string): s is VisitStatus => s in VISIT_LABEL;
