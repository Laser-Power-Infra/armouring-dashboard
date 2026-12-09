import { cachedCards5, cachedIssues, cachedSupply } from "@/lib/cached";
import { launchChrome, printPdf, zip } from "@/lib/cards/pdf";
import { buildModel } from "@/lib/cards/v5/model";
import { machineCards, no2File } from "@/lib/cards/v5/no2";
import { CARDS5, card5File, PART3 } from "@/lib/cards/v5/render";
import { rmjList } from "@/lib/cards/v5/supply3";
import { plantOf } from "@/lib/plant-request";

// Every card of one issue as PDFs in one zip, in the folders of the issued Card No. 2 on Drive (28-Nov-26):
// "Part n - <card>/…"; cards 4–8 split into "1 For process head", "2 For machine", "3 For inspection".
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const asked = new URL(req.url).searchParams.get("issue");
  const issues = await cachedIssues(plant, );
  const issue = asked ? issues.find((i) => String(i.id) === asked) : issues[0];
  const data = issue && (await cachedCards5(plant, issue.id));
  if (!data) return new Response("No such card issue", { status: 404 });
  const m = buildModel(data);
  const rmj = rmjList(m, await cachedSupply(plant, data.issue.id));
  const page = (q: Record<string, string>) => new URL(`/${plant}/cards/production/v5?${new URLSearchParams({ issue: String(data.issue.id), ...q })}`, req.url).href;
  const files = CARDS5.flatMap((c) => {
    const s = data.r2.sections.find((x) => x.cardNo === c.no);
    // ASCII hyphen, not Drive's en dash: older Windows unzip garbles non-ASCII folder names.
    const part = `Part ${c.no} - ${s?.title ?? ("folder" in c ? c.folder : c.fileKey)}`;
    const head = { name: `${part}/${s ? "1 For process head/" : ""}${card5File(c.no, data)}.pdf`, url: page({ card: String(c.no) }) };
    // Part 3 as the issued Card No. 3 folder: issue card, drum assembly, supply plan, then the justifications in their own folder.
    if (c.no === 3)
      return [
        head,
        ...PART3.map((p) => ({ name: `${part}/${p.file(data.issue.cardNo)}.pdf`, url: page({ card: "3", view: p.view }) })),
        ...rmj.map((x) => ({ name: `${part}/Raw Material Requirement Justification/${x.key}.pdf`, url: page({ card: "3", view: "rmj", machine: x.key }) })),
      ];
    if (!s) return [head];
    return [
      head,
      ...machineCards(m, c.no).map((mv) => ({ name: `${part}/2 For machine/${no2File(m, c.no, "machine", mv.name)}.pdf`, url: page({ card: String(c.no), view: "machine", machine: mv.name }) })),
      { name: `${part}/3 For inspection/${no2File(m, c.no, "insp")}.pdf`, url: page({ card: String(c.no), view: "insp" }) },
    ];
  });

  const browser = await launchChrome();
  try {
    // A few pages at a time: the serverless Chromium has little memory.
    const out: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < files.length; i += 3)
      out.push(...(await Promise.all(files.slice(i, i + 3).map(async (f) => ({ name: f.name.replace(/[\\:*?"<>|]/g, "_"), data: await printPdf(browser, f.url) })))));
    const name = card5File(0, data).replace(/^0_KGP_Card0_/, "KGP_Production_Cards_").replace(/[^\w.-]/g, "_");
    return new Response(zip(out), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}.zip"` } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  } finally {
    await browser.close();
  }
}
