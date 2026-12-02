import { z } from "zod";
import { asker } from "@/lib/assistant/ask";
import { AI_CAP_KEY, AI_MODEL, aiBudget, askAi } from "@/lib/assistant/ai";
import { db } from "@/lib/db";

// AI mode (concept §3.2): the MD (admin) only, switched on per session in the panel. Answers only, read only.
// Every answer is logged with its tokens and cost; the month's spend is held under the cap in settings.
export const maxDuration = 120;

const Body = z.object({ text: z.string().trim().min(1).max(1000), path: z.string().max(300), search: z.string().max(500).default("") });

export async function POST(req: Request) {
  const user = await asker();
  if (user?.role !== "admin") return Response.json({ reply: "AI mode is for the MD only." }, { status: 403 });
  const key = process.env.CLAUDE_API_KEY;
  if (!key) return Response.json({ reply: "AI mode is not set up: CLAUDE_API_KEY is missing." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ reply: "Ask a question." }, { status: 400 });
  const { spent, cap } = await aiBudget();
  if (spent >= cap) return Response.json({ reply: `AI limit for this month reached ($${spent.toFixed(2)} of $${cap}). Use the quick questions, or raise ${AI_CAP_KEY} in settings.` }, { status: 429 });

  const { text, path, search } = body.data;
  try {
    const r = await askAi(text, { path, search }, `assistant AI <${user.id}>`, key);
    await db.assistantLog.create({
      data: { userId: user.id, role: user.role, path, question: text, matched: "ai", source: "text", inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens, costUsd: r.cost },
    });
    const now = spent + r.cost;
    const warn = now >= cap * 0.8 ? `AI spend this month: $${now.toFixed(2)} of $${cap} (over 80%).` : null;
    return Response.json({ reply: r.reply, ai: { model: AI_MODEL, cost: r.cost, warn } });
  } catch (e) {
    console.error("assistant AI failed", e);
    return Response.json({ reply: "The AI could not answer now. Try again, or use the quick questions." }, { status: 502 });
  }
}
