// AI mode of the assistant (concept v1 §3.2): the MD only, answers only (phase 1). Claude reads through read-only tools:
// the guided questions and the MCP connector's read tools. Nothing here can change the plan, a lot, a rule or a card.
import Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { z } from "zod";
import { plantToday } from "@/lib/club/load";
import { db } from "@/lib/db";
import { TOOLS } from "@/lib/mcp/server";
import { quickAnswer } from "./ask";
import { costOf, type Usage } from "./ai-cost";
import { QUESTIONS } from "./questions";

export const AI_MODEL = "claude-opus-5-5";
export const AI_CAP_KEY = "assistant_ai_monthly_usd";
export const AI_CAP_DEFAULT = 20;
const MAX_TOOL_CHARS = 40_000; // one tool result; keeps a large table from filling the context (cost)

const SYSTEM = `You are the read-only assistant of the Production Planning and Control app of the Kharagpur (KGP) cable plant, answering the MD.
Rules:
- Answer only from tool results. If the tools do not hold the answer, say "Not found" and what you looked at. Never guess.
- Two views, never mixed: the issued card view (the figures of one issued production card, frozen) and the current status view (live data). Start every answer with the view and the data time, for example "Issued card: Card No. 3, data as of 02-Dec-26 10:02 IST" or "Current status: live as of 02-Dec-26 11:40 IST". If the question is unclear, give both, labelled.
- If the data behind an answer is older than 18 hours, add: "Data older than 18 h - review only, not for issue".
- Say where each figure comes from (the question, table or rule you used).
- Quote the MD's rules word for word with their number and date; never reword or explain a rule in your own words.
- You change nothing and cannot: lots, approvals, Supply from, run orders, men counts, rules and cards stay with the MD on the normal screens. If asked to change something, say so.
- Kharagpur only. Never use Grid data for Kharagpur.
- About labour never say "free" or "idle"; say "the labour can be utilized for some other purposes".
- Never show passwords, keys or bank details.
- The user's message starts with the page they are on; on a lot or machine page, "this" and "what is pending" mean that lot or machine.
- Plain, short English in plain text: no markdown (no #, **, or | tables). For a list, one item per line starting with "- ".`;

const json = (v: unknown) => {
  const s = JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? Number(x) : x));
  return s.length > MAX_TOOL_CHARS ? `${s.slice(0, MAX_TOOL_CHARS)}… (cut: ask for fewer rows, use where/limit)` : s;
};

/** The MCP connector's read-only tools, as Claude tools. Write tools are not listed, so they cannot be called. */
const READ_ONLY = ["list_rules", "list_card_rules", "list_data", "read_data"] as const;

function tools(by: string) {
  const mcp = READ_ONLY.map((name) => {
    const t = TOOLS[name];
    return betaTool({
      name,
      description: t.description,
      inputSchema: z.toJSONSchema(t.input) as { type: "object" },
      run: async (args) => json(await t.run(args, db, by)),
    });
  });
  const quick = betaTool({
    name: "quick_question",
    description:
      "Run one of the app's fixed questions and get its table with the view (issued card / current status / rule list) and data time. " +
      `Questions: ${QUESTIONS.map((q) => `${q.id} (${q.label}${q.needs ? `; needs ${q.needs === "rule" ? "rule_code or machine" : q.needs}` : ""})`).join("; ")}.`,
    inputSchema: {
      type: "object",
      properties: {
        question_id: { type: "string", enum: QUESTIONS.map((q) => q.id) },
        machine: { type: "string", description: "Machine name as on the cards, e.g. Extruder 52" },
        order: { type: "string", description: "Production order, e.g. P726Y-00267" },
        rule_code: { type: "string", description: "Rule number, e.g. KGP-M-01" },
        issue_id: { type: "integer", description: "Card issue id; default the latest card" },
      },
      required: ["question_id"],
      additionalProperties: false,
    },
    run: async (a) => json(await quickAnswer(a.question_id, a)),
  });
  return [quick, ...mcp];
}

/** Month's AI spend and cap, in USD; the cap is the setting assistant_ai_monthly_usd (default 20). */
export async function aiBudget() {
  const month = `${plantToday().slice(0, 7)}-01T00:00:00+05:30`;
  const [spent, cap] = await Promise.all([
    db.assistantLog.aggregate({ where: { matched: "ai", at: { gte: new Date(month) } }, _sum: { costUsd: true } }),
    db.setting.findUnique({ where: { key: AI_CAP_KEY }, select: { value: true } }),
  ]);
  return { spent: spent._sum.costUsd ?? 0, cap: typeof cap?.value === "number" ? cap.value : AI_CAP_DEFAULT };
}

export type AiResult = { reply: string; usage: Required<Pick<Usage, "input_tokens" | "output_tokens">>; cost: number };

export async function askAi(text: string, where: { path: string; search: string }, by: string, key: string): Promise<AiResult> {
  const client = new Anthropic({ apiKey: key });
  const runner = client.beta.messages.toolRunner({
    model: AI_MODEL,
    max_tokens: 16000,
    max_iterations: 8,
    // Server-side fallback when a safety classifier declines: the same request is re-run on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    system: SYSTEM,
    tools: tools(by),
    messages: [{ role: "user", content: `Page: ${where.path}${where.search}\n\n${text}` }],
  });
  let last: Anthropic.Beta.BetaMessage | null = null;
  const total = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  for await (const message of runner) {
    last = message;
    total.input_tokens += message.usage.input_tokens;
    total.output_tokens += message.usage.output_tokens;
    total.cache_creation_input_tokens += message.usage.cache_creation_input_tokens ?? 0;
    total.cache_read_input_tokens += message.usage.cache_read_input_tokens ?? 0;
  }
  const answer = last?.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
  const reply =
    last?.stop_reason === "refusal"
      ? "The AI declined this question. Ask it another way, or use the quick questions."
      : last?.stop_reason === "tool_use"
        ? "The question needed too many lookups. Ask something narrower."
        : answer || "No answer.";
  return { reply, usage: { input_tokens: total.input_tokens, output_tokens: total.output_tokens }, cost: costOf(total) };
}
