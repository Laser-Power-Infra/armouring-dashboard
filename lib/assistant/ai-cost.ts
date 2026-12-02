// Cost of one AI answer, for the monthly cap. Pure.
/** Claude Opus 5.5 list prices, USD per million tokens. */
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };

export type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

// shortcut: priced at Opus 5.5 rates even when a refusal fallback answered on another model; fine for a monthly cap.
export const costOf = (u: Usage) =>
  (u.input_tokens * PRICE.input + u.output_tokens * PRICE.output + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) / 1_000_000;
