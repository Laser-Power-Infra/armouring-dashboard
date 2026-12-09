import { describe, expect, it } from "vitest";
import type { Card5Data } from "../../lib/cards/v5/data.ts";
import { renderDrumAssembly3, type DrumInput } from "../../lib/cards/v5/drum3.ts";
import { buildModel } from "../../lib/cards/v5/model.ts";
import { r2FromFile } from "../../lib/cards/v5/rules.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const job = (day: string, machine: string, prodOrder: string, qty: number, extra: Partial<PlanRow> = {}): PlanRow => ({
  version: "v", rowNo: 0, day, process: "", machine, prodOrder, mc: `MC-${prodOrder}`, partyCable: "", lot: "PL-1", qty, unit: "km", sizeCore: "OUTER sheath",
  material: "–", feed: "", feedStatus: "ok", job: "", ...extra,
});
const data: Card5Data = {
  issue: { id: 1, cardNo: 3, issueDate: "2026-12-08", d0: "2026-12-08", periodEnd: "2026-12-20", s8PulledAt: null, bottleneck: null, review: false, loadedAt: new Date(), halts: [] },
  jobs: [job("2026-12-08", "Extruder 51", "P-A", 3), job("2026-12-09", "Skip 8", "P-B", 5, { feedStatus: "drum", sizeCore: "–" }), job("2026-12-14", "Extruder 51", "P-X", 1.5), job("2026-12-15", "Extruder 51", "P-X", 0.5)],
  notPlanned: [], toConfirm: [], r2: r2FromFile(), workDaysFrom: {}, men: {},
  readAt: { sfg: null, club: null, men: null, bom: null },
};
const A = { drumSize: "DRUM - 84 X 35", drumCode: "MD1" }, B = { drumSize: "DRUM - 43 X 15", drumCode: "MD2" }, C = { drumSize: "STEEL DRUM - 2500", drumCode: "MD3" };
const needRow = (rowNo: number, d: { drumSize: string; drumCode: string | null }, prodOrder: string, usedOn: string, readyBy: string, drumsNeeded: number, fromStock: number, note: string | null = null) => ({
  version: "", rowNo, usedOn, readyBy, late: readyBy < "2026-12-08", ...d, drumsNeeded, fromStock, toAssemble: drumsNeeded - fromStock, prodOrder, partyCable: `Party · ${prodOrder}`, lot: "PL-1", note,
});
const asmRow = (rowNo: number, d: { drumSize: string; drumCode: string }, prodOrder: string, assembleBy: string, was: string | null, usedOn: string, drums: number, flangesFrom: string) => ({
  version: "", rowNo, assembleBy, was, ...d, drums, flangesNeeded: 2 * drums, flangesFrom, prodOrder, partyCable: `Party · ${prodOrder}`, lot: "PL-1", usedOn,
});
const drums: DrumInput = {
  need: [
    needRow(0, A, "P-A", "2026-12-08", "2026-12-04", 10, 3),
    needRow(1, B, "P-B", "2026-12-09", "2026-12-08", 4, 0, "Skip 8: Bare conductor – wound straight on this drum"),
    needRow(2, C, "P-C", "2026-12-14", "2026-12-10", 2, 0),
    needRow(3, { drumSize: "Drum size not in RM Requirement sheet", drumCode: null }, "P-X", "2026-12-14", "2026-12-10", 0, 0),
  ],
  assembly: [
    asmRow(0, A, "P-A", "2026-12-08", "2026-12-04", "2026-12-08", 7, "Kharagpur 4 + BUY 10"),
    asmRow(1, B, "P-B", "2026-12-08", null, "2026-12-09", 4, "Kharagpur stock"),
    asmRow(2, C, "P-C", "2026-12-10", null, "2026-12-14", 2, "To confirm"),
  ],
  stock: [{ ...A, drums: 3, flangesKgp: 4, flangesPp: 0 }, { ...B, drums: 0, flangesKgp: 50, flangesPp: null }, { ...C, drums: 0, flangesKgp: null, flangesPp: null }],
};

describe("Card No. 3 layout – Drum Assembly", () => {
  const html = renderDrumAssembly3(buildModel(data), drums);
  const text = html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

  it("has the front page, the size-wise continuation with the unknown sizes, and one day-by-day page", () => {
    expect(html.match(/<section class="page port"/g)).toHaveLength(3);
    expect(text).toContain("Page 3 of 3");
    expect(text).toContain("Drum Assembly – day by day");
    expect(text).toContain("ACTION REQUIRED – who must act, and by when · Page 1");
  });

  it("lists the actions from the stored rows", () => {
    expect(text).toContain("|1|LATE · 7 drums|Assemble first|");
    expect(text).toContain("|DRUM - 84 X 35 · 10 flanges|Flanges short at Kharagpur|"); // 14 needed, 4 at Kharagpur
    expect(text).toContain("|STEEL DRUM - 2500 · 2 drums|Flange stock – to confirm|");
    expect(text).toContain("|P-X|Drum size not in RM Requirement sheet|");
    expect(text).not.toContain("DRUM - 43 X 15 · "); // enough flanges: no action
  });

  it("prints the figures, the size-wise rows and the day rows", () => {
    expect(text).toContain("|To assemble|13| · flanges 26|");
    expect(text).toContain("|Held up|9|");
    expect(text).toContain("|DRUM - 84 X 35|MD1|10|3|7|14|4|");
    expect(text).toContain("|STEEL DRUM - 2500|MD3|2|0|2|4|to confirm|");
    expect(text).toContain("|Total|16|3|13|26|");
    expect(text).toContain("|P-X|MC-P-X|Party · P-X|2.00 km|");
    expect(text).toContain("|LATE|DRUM - 84 X 35|MD1|7|LATE| · 04 Dec|P-A|MC-P-A|Party · P-A|Outer sheath · 08 Dec|Flanges short at Kharagpur|");
    expect(text).toContain("|08 Dec|DRUM - 43 X 15|MD2|4|08 Dec|P-B|MC-P-B|Party · P-B|Skip 8 · 09 Dec|Kharagpur stock|");
  });
});
