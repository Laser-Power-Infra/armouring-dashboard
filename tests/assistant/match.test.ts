import { describe, expect, it } from "vitest";
import { canAsk, findMachine, findOrder, findRuleCode, matchQuestion, normalize } from "../../lib/assistant/match";
import { QUESTIONS, resolveMachine, roleOf, STALE_WARNING } from "../../lib/assistant/questions";

const MACHINES = ["Skip 7", "Skip (12+7)-1", "MS-14", "Laying 7", "Extruder 5", "Extruder 52", "Sioplas 4"];
const forRole = (r: string) => QUESTIONS.filter((q) => canAsk(q, roleOf(r)));
const id = (text: string, role = "admin") => matchQuestion(text, forRole(role))?.id ?? null;

describe("assistant matcher", () => {
  it("normalizes Devanagari and Bengali digits and punctuation", () => {
    expect(normalize("एक्सट्रूडर ५२, आज?")).toBe("एक्सट्रूडर 52 आज");
    expect(normalize("Laying-৭")).toBe("laying 7");
  });
  it.each([
    ["What is planned on Extruder 52?", "machine_today"],
    ["next job on laying 7", "machine_next"],
    ["एक्सट्रूडर 52 पर अगला काम", "machine_next"],
    ["why not planned", "not_planned"],
    ["lots waiting for my approval", "lots_waiting"],
    ["मंजूरी के लिए कौन से lot बाकी हैं", "lots_waiting"],
    ["men per shift on MS-14", "machine_men"],
    ["Why is HDPE outer sheath only on Extruder 52? rule", "rule_lookup"],
    ["KGP-M-01", "rule_lookup"],
    ["lot check P726Y-00267", "lot_check"],
    ["flange shortage", "drum_shortage"],
    ["what is left to make now", "left_to_make"],
  ])("%s -> %s", (text, want) => expect(id(text)).toBe(want));
  it("nothing matched gives null", () => expect(id("weather in kolkata")).toBeNull());
  it("a role never gets another role's question", () => {
    expect(id("lots waiting for my approval", "operator")).toBeNull();
    expect(id("today's jobs", "operator")).toBe("machine_today");
  });
  it("finds the machine, longest name first, never a prefix of a longer number", () => {
    expect(findMachine("jobs on extruder 52", MACHINES)).toBe("Extruder 52");
    expect(findMachine("jobs on extruder 5 today", MACHINES)).toBe("Extruder 5");
    expect(findMachine("एक्सट्रूडर ५२ पर", MACHINES)).toBe("Extruder 52");
    expect(findMachine("skip 12+7 1", MACHINES)).toBe("Skip (12+7)-1");
    expect(findMachine("ms14 men", MACHINES)).toBe("MS-14");
    expect(findMachine("no machine here", MACHINES)).toBeNull();
  });
  it("finds order and rule numbers", () => {
    expect(findOrder("check p726y-00267 please")).toBe("P726Y-00267");
    expect(findRuleCode("what does kgp-m-01 say")).toBe("KGP-M-01");
    expect(findRuleCode("CR-E-24")).toBe("CR-E-24");
  });
});

describe("assistant machine scope", () => {
  it("operator and inspection see only their own machine", () => {
    expect(resolveMachine("operator", "Laying 7", null, "Extruder 52")).toEqual({ machine: "Laying 7" });
    expect(resolveMachine("operator", "Laying 7", "Extruder 52", null)).toEqual({ reply: "You can see only Laying 7." });
    expect(resolveMachine("inspection", null, null, null)).toHaveProperty("reply");
  });
  it("other roles: named machine, else the page's, else ask", () => {
    expect(resolveMachine("planner", null, "Extruder 52", "Laying 7")).toEqual({ machine: "Extruder 52" });
    expect(resolveMachine("viewer", null, null, "Laying 7")).toEqual({ machine: "Laying 7" });
    expect(resolveMachine("admin", null, null, null)).toHaveProperty("reply");
  });
  it("unknown roles are viewers", () => expect(roleOf("hacker")).toBe("viewer"));
  it("the stale warning is the concept's wording", () => expect(STALE_WARNING).toBe("Data older than 18 h - review only, not for issue"));
});
