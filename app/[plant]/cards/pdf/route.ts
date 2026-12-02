import { launchChrome, printPdf } from "@/lib/cards/pdf";
import { plantOf } from "@/lib/plant-request";

// Card as a PDF download. Card pages are public (proxy.ts guards /admin only), so no cookie is passed.
export const maxDuration = 60;

const CARDS = new Set(["production", "labour", "drum-requirement", "drum-assembly"]);

export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const q = new URL(req.url).searchParams;
  const card = q.get("card") ?? "";
  const issue = q.get("issue") ?? "";
  const v5 = /^v5-([1-8])$/.exec(card)?.[1]; // one of the 8 cards (guides v1, 26-Nov-26)
  if ((!CARDS.has(card) && !v5) || !/^\d*$/.test(issue)) return new Response("Unknown card", { status: 400 });
  const name = (q.get("name") ?? `KGP_${card}`).replace(/[^\w.-]/g, "_");
  // Card 1 prints its template HTML itself (guide v4, 5.4); the other cards print their page.
  const url = v5
    ? new URL(`/${plant}/cards/production/v5?${new URLSearchParams({ card: v5, ...(issue ? { issue } : {}), ...Object.fromEntries([...q].filter(([k]) => k === "view" || k === "machine")) })}`, req.url)
    : new URL(`/${plant}/cards/${card === "production" ? "production/card" : card}${issue ? `?issue=${issue}` : ""}`, req.url);

  const browser = await launchChrome();
  try {
    const pdf = await printPdf(browser, url.href);
    return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  } finally {
    await browser.close();
  }
}
