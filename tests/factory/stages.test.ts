import { describe, expect, it } from "vitest";
import { checkUrl, currentStage, drawingsFor, kmLeft, matchKey, openStage, stageBar, type Line } from "../../lib/factory/stages.ts";

const line = (stage: string, netQty: number, doneQty: number, extra: Partial<Line> = {}): Line => ({
  stage,
  sfgItem: `${stage} item`,
  sfgCode: `${stage}-1`,
  netQty,
  doneQty,
  balance: Math.max(0, netQty - doneQty),
  sfgBom: null,
  fgItemCode: null,
  ...extra,
});

const armoured = [line("CONDUCTOR", 4, 4), line("INSULATION", 4, 2), line("LAYING", 1, 0), line("INNER", 1, 0), line("ARMOURING", 1, 0), line("FINISH", 1, 0)];

describe("stageBar", () => {
  it("shows RM in, every SFG stage the order has, then Testing and Dispatch", () => {
    expect(stageBar(armoured).map((s) => s.label)).toEqual(["RM in", "Conductor", "Insulation", "Laying", "Inner sheath", "Armouring", "Outer sheath", "Testing", "Dispatch"]);
  });
  it("leaves out stages the order does not go through", () => {
    const unarmoured = armoured.filter((l) => l.stage !== "ARMOURING");
    expect(stageBar(unarmoured).some((s) => s.key === "armouring")).toBe(false);
    expect(stageBar([line("CONDUCTOR", 10, 3)]).map((s) => s.key)).toEqual(["rm", "conductor", "testing", "dispatch"]);
  });
  it("names each state in words", () => {
    const bar = stageBar(armoured);
    expect(bar.find((s) => s.key === "conductor")?.state).toBe("Done");
    expect(bar.find((s) => s.key === "insulation")?.state).toBe("In progress");
    expect(bar.find((s) => s.key === "laying")?.state).toBe("Not started");
    expect(bar.find((s) => s.key === "rm")?.state).toBe("Not tracked yet");
  });
  it("adds up several SFG lines of one stage", () => {
    const bar = stageBar([line("CONDUCTOR", 2, 1, { sfgCode: "a" }), line("CONDUCTOR", 3, 3, { sfgCode: "b" })]);
    expect(bar.find((s) => s.key === "conductor")).toMatchObject({ done: 4, net: 5, state: "In progress" });
  });
});

describe("currentStage, openStage, kmLeft", () => {
  it("is the first stage with work left", () => {
    expect(currentStage(stageBar(armoured))).toBe("Insulation");
    expect(currentStage(stageBar([line("CONDUCTOR", 1, 1)]))).toBe("All stages done");
    expect(currentStage(stageBar([]))).toBe("No SFG lines");
  });
  it("opens the asked stage only if the order has it", () => {
    const bar = stageBar(armoured);
    expect(openStage(bar, "laying")).toBe("laying");
    expect(openStage(bar, "nonsense")).toBe("insulation");
    expect(openStage(bar, undefined)).toBe("insulation");
    expect(openStage(stageBar([]), undefined)).toBe("rm");
  });
  it("counts km left at the order's last stage", () => {
    expect(kmLeft(stageBar(armoured))).toBe(1);
    expect(kmLeft(stageBar([line("CONDUCTOR", 10, 3)]))).toBe(7);
  });
});

describe("drawingsFor", () => {
  const drawings = [
    { id: 1, title: "By FG", url: "https://x/1", matchKind: "fg_item", matchValue: "FG-001" },
    { id: 2, title: "By cable", url: "https://x/2", matchKind: "cable", matchValue: "1.1kV 4C x 300 sqmm XLPE" },
    { id: 3, title: "Other", url: "https://x/3", matchKind: "cable", matchValue: "Something else" },
  ];
  it("links by FG item code and by cable name, ignoring case, spaces and dots", () => {
    const got = drawingsFor({ cable: "1.1 KV 4C X 300 SQMM XLPE", fgItemCodes: ["fg 001"] }, drawings);
    expect(got.map((d) => d.id)).toEqual([1, 2]);
    expect(got[0].via).toBe("FG item code FG-001");
  });
  it("links nothing when nothing matches", () => {
    expect(drawingsFor({ cable: null, fgItemCodes: [] }, drawings)).toEqual([]);
  });
  it("matchKey drops case and punctuation", () => expect(matchKey(" 4C x 300-sq.mm ")).toBe("4CX300SQMM"));
});

describe("checkUrl", () => {
  it("takes only https links", () => {
    expect(checkUrl("https://drive.google.com/file/d/abc")).toBeNull();
    expect(checkUrl("http://example.com")).toMatch(/https/);
    expect(checkUrl("javascript:alert(1)")).toMatch(/https/);
    expect(checkUrl("C:\\drawings\\a.pdf")).not.toBeNull();
    expect(checkUrl("not a link")).toMatch(/not a web link/);
  });
});
