import { cachedCards5, cachedDrums, cachedIssues, cachedSupply } from "@/lib/cached";
import { renderCard5 } from "@/lib/cards/v5/render";
import { plantOf } from "@/lib/plant-request";

// One of the 8 cards (guides v1, 26-Nov-26) as its template HTML: shown in the production page frame, printed by app/cards/pdf.
// Card 3: ?view=drum / supply / rmj&machine=<rmjList key>, else the issue card. Cards 4–8: ?view=machine&machine=<name> = a machine card,
// ?view=insp = the inspection card, else the process-head card.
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
  const view = q.get("view");
  // Part 3: the drum assembly reads the issue's drum rows; the supply plan and justifications its RM stock and BOM.
  const extra = no !== 3 ? {} : view === "drum" ? { drums: await cachedDrums(plant, data.issue.id) } : view === "supply" || view === "rmj" ? { supply: await cachedSupply(plant, data.issue.id) } : {};
  return new Response(renderCard5(data, no, view, q.get("machine"), extra), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
