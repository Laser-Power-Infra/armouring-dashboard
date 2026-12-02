import { z } from "zod";
import { ask, asker } from "@/lib/assistant/ask";
import { AI_MODEL, aiBudget, askAi } from "@/lib/assistant/ai";
import { db } from "@/lib/db";

// Typed and spoken questions go to the LLM. open=false (everyone): answers only from the app's data, held to the
// user's role. open=true (AI mode, admin only): may also use general knowledge. Read only either way.
// Without the key, or past the month's cap, the keyword matcher answers instead.
export const maxDuration = 120;

const Body = z.object({
  text: z.string().trim().min(1).max(1000),
  path: z.string().max(300),
  search: z.string().max(500).default(""),
  source: z.enum(["text", "voice"]).default("text"),
  open: z.boolean().default(false),
});

export async function POST(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ reply: "Sign in to use the assistant." }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ reply: "Ask a question." }, { status: 400 });
  const { text, path, search, source, open } = body.data;
  if (open && user.role !== "admin") return Response.json({ reply: "AI mode is for the MD only." }, { status: 403 });

  const key = process.env.CLAUDE_API_KEY;
  const { spent, cap } = await aiBudget();
  if (!key || spent >= cap) {
    if (open) return Response.json({ reply: key ? "AI mode has reached its limit for this month. An admin can raise it in settings." : "AI mode is not set up." }, { status: key ? 429 : 503 });
    return Response.json(await ask({ text: text.slice(0, 500), path, search, source }, user));
  }
  try {
    const r = await askAi(text, { path, search }, user, open ? "open" : "app", key);
    await db.assistantLog.create({
      data: { userId: user.id, role: user.role, path, question: text, matched: open ? "ai" : "llm", source, inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens, costUsd: r.cost },
    });
    return Response.json({ reply: r.reply, ai: open ? { model: AI_MODEL } : undefined });
  } catch (e) {
    console.error("assistant LLM failed", e);
    return Response.json({ reply: "Could not answer now. Try again, or use the quick questions." }, { status: 502 });
  }
}
