// The ERP material names map to Card No. 3's short names, so the planner's compound rules (XLPE / catalyst / PVC / HDPE,
// rod, alloy) read live BOMs as they read data.py.
import { describe, expect, it } from "vitest";
import { shortMat, shortNo } from "../../lib/cards/no3/adapter.ts";

describe("Card No. 3 input from live data", () => {
  it("short material names", () => {
    const cases: [string, string][] = [
      ["Aluminium Wire Rod", "Aluminium Wire Rod"], ["ALLOY WIRE ROD T4 (6201)", "Alloy wire rod 6201"], ["ALLOY WIRE ROD T4 (6201) (CG)", "Alloy wire rod 6201 (CG)"],
      ["LT XLPE (SFG)", "LT XLPE (SFG)"], ["LT CATALYST WITH BLACK MB (SC-1)", "LT catalyst SC-1"], ["HT XLPE SIOPLASS (SFG)", "HT XLPE Sioplas (SFG)"],
      ["SEMICON SIOPLASS (SFG)", "Semicon Sioplas (SFG)"], ["XLPE Compound CCV (FINAL)", "XLPE compound CCV"], ["Semi Con - CCV", "Semicon CCV"],
      ["HDPE COMPOUND (QUAD)", "HDPE compound (Quad)"], ["RP PVC BLACK 1.45", "RP PVC black 1.45"], ["PVC COMPOUND 1.60", "PVC compound 1.60"],
      ["PVC FILLER", "PVC filler"], ["PP FILLER", "PP filler"], ["STEEL STRIP 4*0.80 MM (IS)", "Steel strip 4×0.80 (IS)"], ["STEEL STRIP 4*0.60 MM (N)", "Steel strip 4×0.60 (N)"],
      ["STEEL WIRE 1.40 MM (N)", "Steel wire 1.40 (N)"], ["STEEL WIRE 3.15 MM", "Steel wire 3.15"], ["NON CONDUCTIVE WATER SWELLABLE TAPE 40 * 0.30 MM", "NC WS tape 40×0.30"],
      ["SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.30 MM", "SC WS tape 50×0.30"], ["Polyster Tape 35 MM * 0.036", "Polyester tape 35×0.036"],
      ["RUBBERIZED COTTON TAPE (50 X 0.30 MM)", "Rubberized cotton tape 50×0.30"],
    ];
    for (const [erp, short] of cases) expect(shortMat(erp), erp).toBe(short);
  });
  it("order numbers as plan.py writes them", () => {
    expect([shortNo("P726Y-00294"), shortNo("P126Y-01173")]).toEqual(["294", "1173"]);
  });
});
