import { describe, expect, it } from "vitest";
import { bomChanges, checkOrder } from "../../lib/factory/bom-check.ts";

const line = (stage: string, sfgCode: string, sfgBom: string, netQty: number) => ({ prodOrder: "P126Y-00761", stage, sfgCode, sfgBom, fgItemCode: "FA1300024", contractNo: "S426Y-00165", netQty });
const lines = [line("FINISH", "FA1300024", "CH-FG", 10), line("INSULATION", "SE01", "CH-INS", 30)];
const mcBoms = new Map([["S426Y-00165|FA1300024", { bomId: "NC-1", drumCode: "MD01", drumName: "DRUM 48", packingM: 500 }]]);
const nonChain = new Map([["NC-1", [
  { bom: "NC-1", materialCode: "RP0100015", material: "PVC", qty: 405 },
  { bom: "NC-1", materialCode: "RE0100007", material: "XLPE", qty: 600 },
]]]);
const chainBoms = new Map([
  ["CH-FG", [{ bom: "CH-FG", materialCode: "RP0100015", material: "PVC", qty: 405 }, { bom: "CH-FG", materialCode: "SE01", material: "core", qty: 3 }]],
  ["CH-INS", [{ bom: "CH-INS", materialCode: "RE0100007", material: "XLPE", qty: 210 }]],
]);

describe("BOM at MC stage vs production", () => {
  it("chain BOM predefined for the non-chain BOM", () => {
    expect(checkOrder(lines, mcBoms, new Map([["NC-1", ["CH-FG"]]]), nonChain, chainBoms)?.chain).toBe("Matches");
    expect(checkOrder(lines, mcBoms, new Map([["NC-1", ["CH-OTHER"]]]), nonChain, chainBoms)?.chain).toBe("Different chain BOM");
    expect(checkOrder(lines, mcBoms, new Map(), nonChain, chainBoms)?.chain).toBe("No chain BOM mapped");
    expect(checkOrder(lines, new Map(), new Map(), nonChain, chainBoms)?.chain).toBe("No MC BOM");
  });
  it("rolls the stage BOMs up per unit of the cable and flags the weight that moved", () => {
    const c = checkOrder(lines, mcBoms, new Map([["NC-1", ["CH-FG"]]]), nonChain, chainBoms)!;
    // XLPE: 210 per core-km × 30 core-km ÷ 10 km = 630 per km against 600 at MC stage; SFG items are not raw material
    expect(c.changed).toEqual([{ materialCode: "RE0100007", material: "XLPE", mc: 600, prod: 630, diff: 30 }]);
    expect(c).toMatchObject({ mcKg: 1005, prodKg: 1035, diffKg: 30, diffPct: 2.99, drumCode: "MD01", packingM: 500 });
  });
});

describe("changes in the MC-stage BOM", () => {
  it("BOM, drum and packing changes", () => {
    const a = { contractNo: "S1", itemCode: "F1", bomId: "NC-1", drumCode: "MD01", drumName: null, packingM: 500 };
    expect(bomChanges([a], [{ ...a, bomId: "NC-2", drumCode: "MD02", packingM: 250 }]).map((c) => c.field)).toEqual(["bom", "drum", "packing"]);
    expect(bomChanges([a], [a])).toEqual([]);
    expect(bomChanges([], [a])).toEqual([]);
  });
});

describe("BOM flags", () => {
  it("more is critical, less and missing are checks", async () => {
    const { bomFlags, checkOrder } = await import("../../lib/factory/bom-check.ts");
    const c = checkOrder(lines, mcBoms, new Map([["NC-1", ["CH-OTHER"]]]), nonChain, chainBoms)!;
    const f = bomFlags(c, [{ field: "drum" }]);
    expect(f.map((x) => x.tone)).toEqual(["critical", "critical", "warning"]);
    expect(f[1].text).toContain("XLPE +30");
  });
});
