import { z } from "zod";
import { asker } from "@/lib/assistant/ask";
import { roleOf } from "@/lib/assistant/questions";
import { db } from "@/lib/db";

// Developer feedback from the assistant panel (concept §6): GET = my reports and their status, POST = a new report.
// Context (page, card issue, machine) is taken from where it was sent; the MD approves it on /admin/feedback.

export async function GET() {
  const user = await asker();
  if (!user) return Response.json({ items: [] });
  const items = await db.feedback.findMany({
    where: { userId: user.id },
    orderBy: { at: "desc" },
    take: 30,
    select: { id: true, at: true, kind: true, text: true, status: true, reason: true, target: true, mergedInto: true },
  });
  return Response.json({ items });
}

const Body = z.object({
  kind: z.enum(["bug", "change", "feature"]),
  text: z.string().trim().min(3).max(2000),
  expected: z.string().trim().max(1000).optional(),
  actual: z.string().trim().max(1000).optional(),
  needsMd: z.boolean().default(false),
  path: z.string().max(300),
  search: z.string().max(500).default(""),
});

export async function POST(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ reply: "Sign in to send feedback." }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ reply: "Write what happened (at least a few words)." }, { status: 400 });
  const { search, expected, actual, ...rest } = body.data;
  const params = new URLSearchParams(search);
  const issue = Number(params.get("issue"));
  const row = await db.feedback.create({
    data: {
      ...rest,
      expected: expected || null,
      actual: actual || null,
      userId: user.id,
      role: roleOf(user.role),
      issueId: Number.isInteger(issue) && issue > 0 ? issue : null,
      machine: params.get("machine")?.slice(0, 80) || null,
    },
    select: { id: true },
  });
  return Response.json({ reply: `Thank you. Report #${row.id} is with the admin for approval.` });
}
