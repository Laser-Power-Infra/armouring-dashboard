import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

// Card as a PDF download: headless Chrome prints the card page itself (its A4 landscape print CSS), so the PDF is the
// card as shown. Card pages are public (proxy.ts guards /admin only), so no cookie is passed. CHROME_PATH = a local
// Chrome (Windows dev); unset = the serverless Chromium of @sparticuz/chromium (Vercel).
export const maxDuration = 60;

const CARDS = new Set(["production", "labour", "drum-requirement", "drum-assembly"]);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const card = q.get("card") ?? "";
  const issue = q.get("issue") ?? "";
  const v5 = /^v5-([1-8])$/.exec(card)?.[1]; // one of the 8 cards (guides v1, 26-Nov-26)
  if ((!CARDS.has(card) && !v5) || !/^\d*$/.test(issue)) return new Response("Unknown card", { status: 400 });
  const name = (q.get("name") ?? `KGP_${card}`).replace(/[^\w.-]/g, "_");
  // Card 1 prints its template HTML itself (guide v4, 5.4); the other cards print their page.
  const url = v5
    ? new URL(`/cards/production/v5?${new URLSearchParams({ card: v5, ...(issue ? { issue } : {}), ...Object.fromEntries([...q].filter(([k]) => k === "view" || k === "machine")) })}`, req.url)
    : new URL(`/cards/${card === "production" ? "production/card" : card}${issue ? `?issue=${issue}` : ""}`, req.url);

  const browser = await puppeteer.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { args: chromium.args, executablePath: await chromium.executablePath(), headless: true },
  );
  try {
    const page = await browser.newPage();
    const res = await page.goto(url.href, { waitUntil: "networkidle0", timeout: 45_000 });
    if (!res?.ok()) return new Response(`Card page answered ${res?.status()}`, { status: 502 });
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` } });
  } finally {
    await browser.close();
  }
}
