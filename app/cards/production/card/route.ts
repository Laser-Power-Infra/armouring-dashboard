import { cachedCard1Extras, cachedCardPlan, cachedIssues } from "@/lib/cached";
import { renderCard1 } from "@/lib/cards/card1-html";

// Card 1 as the template HTML (guide v4, section 5): shown in the production page frame and printed by app/cards/pdf.
export async function GET(req: Request) {
  const asked = new URL(req.url).searchParams.get("issue");
  const issues = await cachedIssues();
  const issue = asked ? issues.find((i) => String(i.id) === asked) : issues[0];
  if (!issue) return new Response("No such card issue", { status: 404 });
  const [rows, extras] = await Promise.all([cachedCardPlan(issue.id), cachedCard1Extras(issue.id, issue.rulesVersion)]);
  return new Response(renderCard1({ issue, rows, ...extras }), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
