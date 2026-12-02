import { describe, expect, it } from "vitest";
import { costOf } from "../../lib/assistant/ai-cost";
describe("AI cost", () => {
  it("prices Sonnet 5.5 tokens per million", () => {
    expect(costOf({ input_tokens: 1_000_000, output_tokens: 0 })).toBe(2);
    expect(costOf({ input_tokens: 0, output_tokens: 100_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 0 })).toBeCloseTo(1.1);
  });
});
