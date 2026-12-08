import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { dateTime, int, km } from "@/lib/format";
import { loadOfferPlan } from "@/lib/sales/data";
import { itemId } from "@/lib/sales/status";
import { CALL_LEAD_DAYS } from "@/lib/sales/offer-plan";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Offers to raise" };
export const instant = false;

/** ₹ in lakh, the way the contracts are read: 1 Cr = 100 lakh. */
const lakh = (v: number) => Math.round(v / 1e3) / 100;

const TONES = { "Raise full offer": "good", "Raise part offer": "good", "Wait: full qty needed": "warning", "Nothing ready": "neutral" } as const;

/** The inspection offer to raise today against each client contract: stock on its open MCs plus what is ready by the inspection day. */
export default async function OffersPage({ params, searchParams }: PageProps<"/[plant]/factory/offers">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const { contracts, today, inspectionDay, pulledAt } = await loadOfferPlan(dbFor(plant));
  const raise = contracts.filter((c) => c.verdict === "Raise full offer" || c.verdict === "Raise part offer");
  const waiting = contracts.filter((c) => c.verdict === "Wait: full qty needed");
  const initialFilters = typeof sp.verdict === "string" ? { verdict: sp.verdict } : undefined;

  const contractColumns: SortColumn[] = [
    { key: "contractNo", label: "Contract", kind: "text" },
    { key: "party", label: "Party", kind: "text", filter: true },
    { key: "owner", label: "Marketing", kind: "text", filter: true },
    { key: "verdict", label: "Proposal", kind: "text", filter: true, tones: TONES },
    { key: "scheme", label: "Scheme", kind: "text", filter: true },
    { key: "value", label: "Order value ₹ lakh", kind: "number", format: "num" },
    { key: "toOffer", label: "Left to offer", kind: "number", format: "km" },
    { key: "fromStock", label: "In stock now", kind: "number", format: "km" },
    { key: "fromProduction", label: `Ready by ${inspectionDay}`, kind: "number", format: "km" },
    { key: "offer", label: "Offer qty", kind: "number", format: "km" },
    { key: "offerValue", label: "Offer value ₹ lakh", kind: "number", format: "num" },
    { key: "short", label: "Short", kind: "number", format: "km" },
  ];
  const contractRows = contracts.map((c) => ({
    key: c.contractNo,
    contractNo: c.contractNo,
    party: c.party,
    owner: c.owner,
    verdict: c.verdict,
    scheme: c.partAllowed ? "Part inspection (≥ ₹1 Cr)" : "Full only (< ₹1 Cr)",
    value: lakh(c.value),
    toOffer: c.toOffer,
    fromStock: c.fromStock,
    fromProduction: c.fromProduction,
    offer: c.offer,
    offerValue: lakh(c.offerValue),
    short: c.short,
  }));

  const lineColumns: SortColumn[] = [
    { key: "contract", label: "Contract / line", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id" },
    { key: "verdict", label: "Proposal", kind: "text", filter: true, tones: TONES },
    { key: "item", label: "Item", kind: "text" },
    { key: "um", label: "Unit", kind: "text" },
    { key: "mcNos", label: "Open MC", kind: "text" },
    { key: "toOffer", label: "Left to offer", kind: "number", format: "km" },
    { key: "fromStock", label: "In stock now", kind: "number", format: "km" },
    { key: "fromProduction", label: `Ready by ${inspectionDay}`, kind: "number", format: "km" },
    { key: "offer", label: "Offer qty", kind: "number", format: "km" },
    { key: "short", label: "Short", kind: "number", format: "km" },
    { key: "note", label: "Note", kind: "text" },
  ];
  const lineRows = contracts
    .filter((c) => c.verdict !== "Nothing ready")
    .flatMap((c) =>
      c.lines.map((l) => ({
        key: `${l.contractNo}_${l.slno}`,
        id: itemId(l.contractNo, l.slno),
        contract: `${l.contractNo} / ${l.slno}`,
        verdict: c.verdict,
        item: l.item,
        um: l.um,
        mcNos: l.mcNos.join(", "),
        toOffer: l.toOffer,
        fromStock: l.fromStock,
        fromProduction: l.fromProduction,
        offer: c.verdict === "Wait: full qty needed" ? 0 : l.offer,
        short: l.short,
        note: [l.requested ? `Request in SFG: ${l.requested}` : "", l.noReadyDate.length ? `No ready date: ${l.noReadyDate.join(", ")}` : ""].filter(Boolean).join(" · "),
      })),
    );

  return (
    <FactoryShell
      plant={plant}
      page="/offers"
      title="Inspection offers to raise"
      subtitle={`Raised today ${today} for inspection by ${inspectionDay} (${CALL_LEAD_DAYS} days ahead). Stock on open MCs plus Club & Run's ready dates; ERP pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST.`}
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Contracts to offer today" value={int(raise.length)}  />
        <Stat label="Offer qty" value={km(raise.reduce((a, c) => a + c.offer, 0), 1)} unit="km" />
        <Stat label="Offer value" value={km(raise.reduce((a, c) => a + c.offerValue, 0) / 1e7, 2)} unit="₹ Cr" />
        <Stat label="Under ₹1 Cr, waiting for full qty" value={int(waiting.length)} tone={waiting.length ? "warning" : undefined} />
      </div>
      <Panel
        id="contracts"
        title="By contract"
        subtitle="A contract of ₹1 Cr or more is proposed under the part inspection scheme with whatever is ready; a smaller one only when every open line can be offered in full. Order value = rate × ordered qty."
        glyph="list"
      >
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="Offers by contract" columns={contractColumns} rows={contractRows} rowKey="key" initialFilters={initialFilters} defaultSort={{ key: "offerValue", dir: "desc" }} empty="No contract has anything left to offer." />
      </Panel>
      <Panel id="lines" title="Offer lines" subtitle="Each contract line of the proposals, with the open MC to offer it against. A line under a contract that has to wait shows offer 0." glyph="list">
        <SortTable label="Offer lines" columns={lineColumns} rows={lineRows} rowKey="key" defaultSort={{ key: "offer", dir: "desc" }} empty="Nothing to offer today." />
      </Panel>
    </FactoryShell>
  );
}
