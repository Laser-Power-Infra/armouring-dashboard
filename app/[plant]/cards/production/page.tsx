import Link from "next/link";
import { connection } from "next/server";
import { buttonClass } from "@/components/ui/button";
import { cachedCards5 } from "@/lib/cached";
import { buildModel } from "@/lib/cards/v5/model";
import { machineCards, no2File } from "@/lib/cards/v5/no2";
import { CARDS5, card5File } from "@/lib/cards/v5/render";
import { CardShell, pickIssue } from "../_parts";
import { plantOf } from "@/lib/plant-request";

// The 8 production cards (guides v1, 26-Nov-26) built by ./v5; ?card=1..8, card 1 when unset.
// The old v4 machine card (./card) is hidden from the page (02-Dec-26) but its route is kept.
export const instant = false;

export default async function ProductionCardsPage({ params, searchParams }: PageProps<"/[plant]/cards/production">) {
  await connection();
  const plant = await plantOf(params);
  const picked = await pickIssue(plant, searchParams);
  if (!picked) return <CardShell plant={plant} active="/production" picked={null} />;
  const sp = await searchParams;
  const card = CARDS5.find((c) => c.no === Number(sp.card)) ?? CARDS5[0];
  const issueQ = picked.issue.id !== picked.issues[0].id ? `issue=${picked.issue.id}&` : "";
  const tab = (href: string, label: string, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`whitespace-nowrap rounded px-2.5 py-1 text-label ${on ? "bg-ink text-surface" : "text-ink-2 hover:bg-line"}`}>
      {label}
    </Link>
  );
  const data = await cachedCards5(plant, picked.issue.id);
  // Cards 4–8 (Card No. 2 layout): section head, one machine card per working machine, inspection.
  const m = data && card.no >= 4 ? buildModel(data) : null;
  const machines = m ? machineCards(m, card.no).map((x) => x.name) : [];
  const view = sp.view === "insp" ? "insp" : sp.view === "machine" && machines.includes(String(sp.machine)) ? "machine" : "head";
  const machine = view === "machine" ? String(sp.machine) : "";
  const viewQ = view === "head" ? {} : { view, ...(machine ? { machine } : {}) };
  const sub = (q: Record<string, string>) => `/${plant}/cards/production?${new URLSearchParams({ ...(issueQ ? { issue: String(picked.issue.id) } : {}), card: String(card.no), ...q })}`;
  return (
    <CardShell plant={plant} active="/production" picked={picked}>
      <nav aria-label="Production cards" className="no-print flex flex-wrap items-center gap-1 border-b border-line-2 bg-surface px-4 py-1.5 sm:px-6">
        {CARDS5.map((c) => tab(`/${plant}/cards/production?${issueQ}card=${c.no}`, `${c.no}. ${c.label}`, c.no === card.no))}
        {data && (
          <span className="ml-auto flex gap-2">
            <a className={buttonClass()} href={`/${plant}/cards/pdf?${new URLSearchParams({ card: `v5-${card.no}`, issue: String(picked.issue.id), name: m && view !== "head" ? no2File(m, card.no, view, machine) : card5File(card.no, data), ...viewQ })}`} download>
              Download card {card.no} PDF
            </a>
            {/* Every card of the issue, as the Drive folders of Card No. 2 (app/cards/zip); takes a minute or two. */}
            <a className={buttonClass()} href={`/${plant}/cards/zip?issue=${picked.issue.id}`} download>
              Download all (ZIP)
            </a>
          </span>
        )}
      </nav>
      {m && (
        <nav aria-label="Section cards" className="no-print flex flex-wrap items-center gap-1 border-b border-line-2 bg-surface px-4 py-1.5 sm:px-6">
          {tab(sub({}), "Section head", view === "head")}
          {machines.map((x) => tab(sub({ view: "machine", machine: x }), x, machine === x))}
          {tab(sub({ view: "insp" }), "Inspection", view === "insp")}
        </nav>
      )}
      <iframe key={`${card.no}-${view}-${machine}`} title={card.label} src={`/${plant}/cards/production/v5?${new URLSearchParams({ issue: String(picked.issue.id), card: String(card.no), ...viewQ })}`} className="w-full flex-1 border-0" style={{ minHeight: "calc(100vh - 6rem)" }} />
    </CardShell>
  );
}
