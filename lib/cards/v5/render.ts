// The 8 cards of one issue (guides v1, 26-Nov-26): card number → its HTML, and the PDF file name of each.
import type { Card5Data } from "./data.ts";
import { renderGlance } from "./glance.ts";
import { buildModel } from "./model.ts";
import { renderRaw } from "./raw.ts";
import { renderInspection, renderMachineCard, renderSectionHead } from "./no2.ts";
import { renderSummary } from "./summary.ts";

/** Tabs of the production page: card number, short label, file key (cards 4–8 take theirs from R2 sections). */
export const CARDS5 = [
  { no: 1, label: "Summary", fileKey: "Summary" },
  { no: 2, label: "All machines", fileKey: "All_Machines_at_a_Glance" },
  { no: 3, label: "Raw material", fileKey: "Raw_Material" },
  { no: 4, label: "Drawing & Conductor", fileKey: "Drawing_Conductor" },
  { no: 5, label: "Insulation & Sheath", fileKey: "Insulation_Sheath" },
  { no: 6, label: "Sioplas", fileKey: "Sioplas" },
  { no: 7, label: "Laying", fileKey: "Laying" },
  { no: 8, label: "Armouring", fileKey: "Armouring" },
] as const;

/** Cards 4–8 (Card No. 2 layout): `view` "machine" = the machine card of `machine`, "insp" = the inspection card, else the section-head card. */
export function renderCard5(data: Card5Data, no: number, view?: string | null, machine?: string | null): string {
  const m = buildModel(data);
  if (no === 1) return renderSummary(m);
  if (no === 2) return renderGlance(m);
  if (no === 3) return renderRaw(m);
  if (view === "machine") return renderMachineCard(m, no, machine ?? "");
  if (view === "insp") return renderInspection(m, no);
  return renderSectionHead(m, no);
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ddMon = (d: string) => `${+d.slice(8)}${MON[+d.slice(5, 7) - 1]}`;
/** "1_KGP_Summary_Card_No3_27Nov-16Dec" (ground rule 6), without ".pdf". */
export function card5File(no: number, data: Pick<Card5Data, "issue" | "r2">) {
  const key = data.r2.sections.find((s) => s.cardNo === no)?.fileKey ?? CARDS5.find((c) => c.no === no)?.fileKey ?? `Card${no}`;
  const { cardNo, d0, periodEnd } = data.issue;
  return `${no}_KGP_${key}_Card_No${cardNo ?? "–"}_${ddMon(d0)}-${ddMon(periodEnd ?? d0)}`;
}
