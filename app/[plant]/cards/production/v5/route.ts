import { cachedCards5, cachedIssues } from "@/lib/cached";
import { renderCard5 } from "@/lib/cards/v5/render";
import { plantOf } from "@/lib/plant-request";

// One of the 8 cards (guides v1, 26-Nov-26) as its template HTML: shown in the production page frame, printed by app/cards/pdf.
// Cards 4–8: ?view=machine&machine=<name> = a machine card, ?view=insp = the inspection card, else the section-head card.
export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const q = new URL(req.url).searchParams;
  const no = Number(q.get("card"));
  if (!Number.isInteger(no) || no < 1 || no > 8) return new Response("Card must be 1 to 8", { status: 400 });
  const asked = q.get("issue");
  const issues = await cachedIssues(plant, );
  const issue = asked ? issues.find((i) => String(i.id) === asked) : issues[0];
  const data = issue && (await cachedCards5(plant, issue.id));
  if (!data) return new Response("No such card issue", { status: 404 });
  return new Response(renderCard5(data, no, q.get("view"), q.get("machine")), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
