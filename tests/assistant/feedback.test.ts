import { describe, expect, it } from "vitest";
import { decide } from "../../lib/assistant/feedback";

const item = (status: string) => ({ id: 5, status });

describe("feedback decisions", () => {
  it("approves a new report with a priority and optional target", () => {
    expect(decide(item("new"), "approve", { priority: "high", target: "2026-12-10" })).toEqual({ status: "approved", priority: "high", target: new Date("2026-12-10T00:00:00Z"), reason: null });
    expect(decide(item("new"), "approve", {})).toBe("Pick a priority.");
    expect(decide(item("new"), "approve", { priority: "low", target: "soon" })).toBe("The target date is not a date.");
  });
  it("reject and ask-for-detail need a reason", () => {
    expect(decide(item("new"), "reject", { reason: " " })).toBe("Give the reason for rejecting.");
    expect(decide(item("need_detail"), "reject", { reason: "out of scope" })).toEqual({ status: "rejected", reason: "out of scope" });
    expect(decide(item("new"), "need_detail", { reason: "which machine?" })).toEqual({ status: "need_detail", reason: "which machine?" });
  });
  it("merges only into another report", () => {
    expect(decide(item("new"), "merge", { mergedInto: "3" })).toEqual({ status: "merged", mergedInto: 3 });
    expect(decide(item("new"), "merge", { mergedInto: "5" })).toBe("Give the number of the other report.");
  });
  it("approved work moves forward one step at a time", () => {
    expect(decide(item("approved"), "in_progress", {})).toEqual({ status: "in_progress" });
    expect(decide(item("in_progress"), "in_test", {})).toEqual({ status: "in_test" });
    expect(decide(item("in_test"), "released", {})).toEqual({ status: "released" });
    expect(typeof decide(item("approved"), "released", {})).toBe("string");
    expect(typeof decide(item("new"), "in_progress", {})).toBe("string");
  });
  it("a decided report cannot be decided again", () => {
    expect(typeof decide(item("rejected"), "approve", { priority: "high" })).toBe("string");
    expect(typeof decide(item("approved"), "reject", { reason: "x" })).toBe("string");
  });
});
