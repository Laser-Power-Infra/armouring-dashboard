import { describe, expect, it } from "vitest";
import { drumMovements, flangeOfDrum, productionCheck } from "../../lib/drum-purchase/production.ts";

const flanges = [
  { code: "SP0700134", name: 'WOODEN FLANGE-43" * 2.25C 13"G4', flangeKey: "43×2.25 C13", dia: 43, thick: 2.25, c: 13, seg: 0 },
  { code: "SP0700235", name: "WOODEN FLANGE-43\" * 2.25''C 16\"", flangeKey: "43×2.25 C16", dia: 43, thick: 2.25, c: 16, seg: 0 },
  { code: "SP0700105", name: 'WOODEN FLANGE-54 * 2.5"C 18"', flangeKey: "54×2.5 C18", dia: 54, thick: 2.5, c: 18, seg: 0 },
];
const bom = [
  { drumCode: "MD0100085", itemCode: "SP0700134", qtyPerDrum: 2 },
  { drumCode: "MD0100085", itemCode: "SP0700140", qtyPerDrum: 6 },
];
const row = (TNATURE: string, ITEM_CODE: string, ITEM_NAME: string, GODOWN_NAME: string, TXN_DAY: string, RECD: number, ISSUED: number) => ({ TNATURE, ITEM_CODE, ITEM_NAME, GODOWN_NAME, TXN_DAY, RECD: String(RECD), ISSUED: String(ISSUED) });

describe("drum production entry check", () => {
  it("keeps only production receipts of wooden drums and production issues of wooden flanges", () => {
    const m = drumMovements([
      row("PROD", "MD0100085", "DRUM - 43 X 15 X 28 X 2.25", "FG KGP SHED 1 P0061", "2026-12-01", 10, 0),
      row("PROD", "MD0200005", "STEEL DRUM - 2500X1500X1400", "STEEL DRUM GODOWN S5 GF", "2026-12-01", 3, 0),
      row("GRNI", "SP0700134", 'WOODEN FLANGE-43" * 2.25C 13"G4', "RM KGP SHED 1", "2026-12-01", 500, 0),
      row("PROD", "SP0700134", 'WOODEN FLANGE-43" * 2.25C 13"G4', "STORE KGP SHED 2", "2026-12-01", 0, 20),
      row("PROD", "SP0700134", 'WOODEN FLANGE-43" * 2.25C 13"G4', "PACKING ITEM STORE S10", "2026-12-01", 0, 8),
    ]);
    expect(m).toEqual([
      { plant: "kgp", day: "2026-12-01", code: "MD0100085", name: "DRUM - 43 X 15 X 28 X 2.25", kind: "drum", made: 10, issued: 0 },
      { plant: "kgp", day: "2026-12-01", code: "SP0700134", name: 'WOODEN FLANGE-43" * 2.25C 13"G4', kind: "flange", made: 0, issued: 20 },
      { plant: "dhulagori", day: "2026-12-01", code: "SP0700134", name: 'WOODEN FLANGE-43" * 2.25C 13"G4', kind: "flange", made: 0, issued: 8 },
    ]);
  });

  it("finds the flange of a drum from the BOM, else from its size when only one flange fits", () => {
    expect(flangeOfDrum("MD0100085", "DRUM - 43 X 15 X 28 X 2.25", bom, flanges)).toEqual({ flange: "SP0700134", perDrum: 2 });
    expect(flangeOfDrum("MD0100068", "DRUM - 54 X 20 X 36 X 2.5", bom, flanges)).toEqual({ flange: "SP0700105", perDrum: 2 });
    expect(flangeOfDrum("MD0100156", "DRUM - 43 X 16 X 32 X 2.25", bom, flanges)).toBeNull(); // C13 or C16: wrong BOM
    const withLombu = [...flanges, { code: "SP0700264", name: 'WOODEN FLANGE-43" * 2.25C 13"G4 (LOMBU)', flangeKey: "43×2.25 C13 (LOMBU)", dia: 43, thick: 2.25, c: 13, seg: 0 }];
    expect(flangeOfDrum("MD0100068", "DRUM - 54 X 20 X 36 X 2.5 (LOMBU)", bom, withLombu)).toEqual({ flange: "SP0700105", perDrum: 2 }); // no LOMBU 54 flange: the ordinary one
    expect(flangeOfDrum("MD0100999", "DRUM - 43 X 15 X 40 X 2.25", bom, withLombu.filter((x) => x.code !== "SP0700235"))).toEqual({ flange: "SP0700134", perDrum: 2 }); // LOMBU flange not for ordinary drums
  });

  it("flags drums without a production entry, flanges not issued, and entries at the other plant", () => {
    const d = (plant: "kgp" | "dhulagori", day: string, code: string, name: string, made: number) => ({ plant, day, code, name, kind: "drum" as const, made, issued: 0 });
    const f = (plant: "kgp" | "dhulagori", day: string, code: string, issued: number) => ({ plant, day, code, name: code, kind: "flange" as const, made: 0, issued });
    const { rows, unmapped } = productionCheck(
      [
        d("kgp", "2026-12-01", "MD0100085", "DRUM - 43 X 15 X 28 X 2.25", 10), f("kgp", "2026-12-01", "SP0700134", 20), // matched
        d("kgp", "2026-12-02", "MD0100085", "DRUM - 43 X 15 X 28 X 2.25", 6), f("kgp", "2026-12-02", "SP0700134", 20), // 4 without entry
        d("kgp", "2026-12-03", "MD0100068", "DRUM - 54 X 20 X 36 X 2.5", 5), // flanges not issued
        d("dhulagori", "2026-12-04", "MD0100085", "DRUM - 43 X 15 X 28 X 2.25", 7), f("kgp", "2026-12-04", "SP0700134", 14), // other plant
        d("dhulagori", "2026-12-04", "MD0100156", "DRUM - 43 X 16 X 32 X 2.25", 9),
      ],
      bom,
      flanges,
    );
    const by = (plant: string, day: string) => rows.find((r) => r.plant === plant && r.day === day)!;
    expect(by("kgp", "2026-12-01")).toMatchObject({ status: "Matched", drums: 10, byFlanges: 10, withoutEntry: 0 });
    expect(by("kgp", "2026-12-02")).toMatchObject({ status: "Production entry missing", withoutEntry: 4 });
    expect(by("kgp", "2026-12-03")).toMatchObject({ status: "Flanges not issued", withoutEntry: -5, flangeName: "54×2.5 C18" });
    expect(by("kgp", "2026-12-04")).toMatchObject({ status: "Entered at the other plant", withoutEntry: 7 });
    expect(by("dhulagori", "2026-12-04")).toMatchObject({ status: "Entered at the other plant", withoutEntry: -7 });
    expect(unmapped).toEqual([{ plant: "dhulagori", code: "MD0100156", name: "DRUM - 43 X 16 X 32 X 2.25", drums: 9, first: "2026-12-04", last: "2026-12-04", suggested: null, suggestedName: null, explained: 0 }]);
  });

  it("reads the flange of a drum missing from the BOM from the flanges issued on its days, and keeps it as wrong BOM", () => {
    const moves = [
      { plant: "dhulagori" as const, day: "2026-12-10", code: "MD0100085", name: "DRUM - 43 X 15 X 28 X 2.25", kind: "drum" as const, made: 60, issued: 0 },
      { plant: "dhulagori" as const, day: "2026-12-10", code: "MD0100156", name: "DRUM - 43 X 16 X 32 X 2.25", kind: "drum" as const, made: 30, issued: 0 },
      { plant: "dhulagori" as const, day: "2026-12-10", code: "SP0700134", name: "C13", kind: "flange" as const, made: 0, issued: 180 },
      { plant: "kgp" as const, day: "2026-05-26", code: "MD0100140", name: "DRUM - 43 X 15 X 36 X 2.5 (LOMBU)", kind: "drum" as const, made: 30, issued: 0 },
      { plant: "kgp" as const, day: "2026-05-26", code: "SP0700264", name: 'WOODEN FLANGE-43" * 2.25C 13"G4 (LOMBU)', kind: "flange" as const, made: 0, issued: 60 },
    ];
    const { rows, unmapped } = productionCheck(moves, bom, flanges);
    expect(rows.map((r) => [r.plant, r.flangeName, r.status, r.drums])).toEqual([
      ["dhulagori", "43×2.25 C13", "Matched", 90],
      ["kgp", "43×2.25 C13 (LOMBU)", "Matched", 30],
    ]);
    expect(unmapped.map((u) => [u.code, u.suggested, u.explained])).toEqual([
      ["MD0100156", "SP0700134", 30],
      ["MD0100140", "SP0700264", 30],
    ]);
  });
});
