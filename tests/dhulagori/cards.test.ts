// Poly Park cards (Puja, 12-Dec-26): the HT plan as a card issue for the unchanged Kharagpur card templates.
import { describe, expect, it } from "vitest";
import { cardRows, notPlannedRows, PP_R2, shortCable, toConfirmRows } from "../../lib/dhulagori/cards.ts";
import { istText } from "../../lib/dhulagori/make-cards.ts";
import { HT_RULES } from "../../lib/dhulagori/ht-rules.ts";
import type { HtInput, HtPlan, HtRow } from "../../lib/dhulagori/ht-plan.ts";

const CABLE = "3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV";
const row = (x: Partial<HtRow>): HtRow => ({ d: 0, day: "2026-12-12", machine: "MST-1", stage: "CONDUCTOR", prodOrder: "P126Y-00001", lotNo: "PL-01", party: "KESCO · N926Y-00014", cable: CABLE, qty: 4.2, unit: "core km", rate: 12, share: 0.35, feed: "Aluminium rod · store", labels: [], ...x });
const plan = (rows: HtRow[], extra: Partial<HtPlan> = {}): HtPlan => ({
  d0: "2026-12-12", days: 38, pulledAt: "12-Dec-26 18:21", lots: ["Under production", "PL-01"], rows, held: [], notPlanned: [],
  orders: [{ prodOrder: "P126Y-00001", lotNo: "PL-01", party: "KESCO", cable: CABLE, kv: 11, sqmm: 300, cores: 3, armour: "steel strip 4×0.8", core: "Poly Park", routes: [], outerEnd: null }] as HtPlan["orders"],
  ...extra,
});
const input: HtInput = { pulledAt: "12-Dec-26 18:21", orders: [{ prodOrder: "P126Y-00001", mcNo: "N926Y-00014", party: "KESCO", cable: CABLE, approved: true, lines: [] }] };

describe("Poly Park card rule set (Kharagpur card format)", () => {
  it("has cards 4–8, and every machine sits in one of their sections", () => {
    expect(PP_R2.sections.map((s) => s.cardNo)).toEqual([4, 5, 6, 7, 8]);
    const sections = new Set(PP_R2.sections.map((s) => s.section));
    for (const m of PP_R2.machines) expect(sections.has(m.section), m.machine).toBe(true);
    expect(PP_R2.label.get("format:plant")).toBe("Poly Park");
  });
  it("lists every machine the HT rules route to", () => {
    const names = new Set(PP_R2.machines.map((m) => m.machine));
    for (const m of ["MST-1", "MST-2", "MST-6", "MST-7", "CCV Line", "Sioplass-01", "Sioplass Line 2", "Taping No-1", "DT-3", "DT-4", "Extruder 59", "Extruder 60", "Extruder 36", "Armouring No-1", "Armouring No-4", "Armouring No-6"]) expect(names.has(m), m).toBe(true);
  });
});

describe("HT plan → card rows", () => {
  it("prints the cable short, keeps the job on its machine and feed", () => {
    expect(shortCable(CABLE)).toBe("3C×300 Al strip XLPE 11 kV");
    const { rows, halts } = cardRows(plan([row({}), row({ stage: "FINISH", machine: "Extruder 59", unit: "km", feed: "Armoured · Armouring No-1" })]), input);
    expect(halts).toEqual([]);
    expect(rows[0]).toMatchObject({ rowNo: 1, process: "Multistrand", machine: "MST-1", mc: "N926Y-00014", partyCable: "KESCO · 3C×300 Al strip XLPE 11 kV", unit: "core km", sizeCore: "300 sq mm – 11 kV core", job: "HT conductor", feeds: [{ item: "Aluminium Wire Rod", source: "RM_STORE" }] });
    expect(rows[1]).toMatchObject({ sizeCore: "OUTER sheath", unit: "km", job: "Outer sheath", feeds: [{ item: "Armoured", source: "MACHINE", fromMachine: "Armouring No-1" }] });
  });
  it("halt rows of the plan become the issue's halts, not job lines", () => {
    const { rows, halts } = cardRows(plan([row({ prodOrder: "–", machine: "Sioplass-01", stage: "INSULATION", cable: "Change 11 → 33 kV", labels: ["Halt · E4"] }), row({})]), input);
    expect(rows).toHaveLength(1);
    expect(halts).toEqual([{ machine: "Sioplass-01", day: "2026-12-12", note: "Changeover halt", detail: "Change 11 → 33 kV – Halt · E4" }]);
  });
  it("held stages go to not planned with their code; the MD's K points to confirm", () => {
    const p = plan([], { held: [{ prodOrder: "P126Y-00308", lotNo: "PL-02", party: "WBSEDCL", cable: CABLE, stage: "FINISH", left: 2, unit: "km", code: "Q1", text: "No rate" }] });
    expect(notPlannedRows(p)).toEqual([{ customer: "WBSEDCL", orders: "P126Y-00308 outer sheath", lot: "PL-02", reasonCode: "Q1", crQty: null, sfgQty: null }]);
    const tc = toConfirmRows(p);
    expect(tc.slice(0, HT_RULES.toConfirm.length).map((t) => t.orderRef)).toEqual(HT_RULES.toConfirm.map(([c]) => c));
    expect(tc.find((t) => t.orderRef === "P126Y-00308")).toMatchObject({ valueUsed: "not planned", who: "MD" });
    expect(tc.map((t) => t.seq)).toEqual(tc.map((_, i) => i + 1));
  });
  it("read times print in IST like the Kharagpur cards", () => {
    expect(istText("2026-12-12T13:20:00.000Z")).toBe("12-Dec-26 18:50");
  });
});
