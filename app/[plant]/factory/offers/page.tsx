import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import type { SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { dateTime, int, km } from "@/lib/format";
import { loadOfferPlan } from "@/lib/sales/data";
import { itemId } from "@/lib/sales/status";
import { INSPECTION_LABEL, PART_CHOICE_LABEL, partyOrProject, rupees, whatsappLink } from "@/lib/sales/offer-plan";
import { OffersViews } from "./views";
import { PlanToggle } from "./plan-toggle";
import { factoryMe } from "@/lib/factory/me";
import { OfferRulesForm } from "./rules-form";
import { WhatsAppForm } from "./whatsapp-form";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · Offers to raise" };
export const instant = false;

/** ₹ in lakh, the way the contracts are read: 1 Cr = 100 lakh. */
const lakh = (v: number) => Math.round(v / 1e3) / 100;

const TONES = { "Raise full offer": "good", "Raise part offer": "good", "Hold: PV better later": "warning", "Wait: full qty needed": "warning", "Nothing ready": "neutral" } as const;

/** The inspection offer to raise today against each client contract: stock on its open MCs plus what is ready by the inspection day. */
export default async function OffersPage({ params, searchParams }: PageProps<"/[plant]/factory/offers">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const livePlan = sp.plan === "live";
  const [{ contracts, rules, rulesSaved, today, inspectionDay, pulledAt, pvPulledAt, plan: planInfo, entries, readiness, whatsapp, owners }, me] = await Promise.all([loadOfferPlan(dbFor(plant), livePlan), factoryMe()]);
  const limit = rupees(rules.partOfferMinValue);
  const who = new Map(contracts.map((c) => [c.contractNo, partyOrProject(c.party, c.poNo)]));
  const raise = contracts.filter((c) => c.verdict === "Raise full offer" || c.verdict === "Raise part offer");
  const waiting = contracts.filter((c) => c.verdict === "Wait: full qty needed");
  const held = contracts.filter((c) => c.verdict === "Hold: PV better later");
  const initialFilters = typeof sp.verdict === "string" ? { verdict: sp.verdict } : undefined;

  const contractColumns: SortColumn[] = [
    { key: "priority", label: "Priority", kind: "text", filter: true, tones: { "P1 · armouring started": "critical", P2: "neutral" } },
    { key: "contractNo", label: "Contract", kind: "text" },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "owner", label: "Marketing", kind: "text", filter: true },
    { key: "verdict", label: "Proposal", kind: "text", filter: true, tones: TONES },
    { key: "offerOn", label: "Proposed offer date", kind: "date" },
    { key: "readyBy", label: "Expected ready (all items)", kind: "date" },
    { key: "offerStatus", label: "Offer status", kind: "text", filter: true, tones: { "Not offered": "warning", "Part offered": "neutral" } },
    { key: "offerNos", label: "Offer nos.", kind: "text" },
    { key: "items", label: "Items: slno · item · left · expected ready · proposed offer", kind: "text", width: "26%" },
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
    priority: c.priority === 1 ? "P1 · armouring started" : "P2",
    party: who.get(c.contractNo) ?? null,
    owner: c.owner,
    verdict: c.verdict,
    offerOn: c.offerOn ?? "Not covered by plan",
    offerStatus: c.lines.every((l) => l.offerStatus === "Not offered") ? "Not offered" : "Part offered",
    offerNos: [...new Set(c.lines.flatMap((l) => l.offerNos))].join(", "),
    slnos: c.lines.map((l) => l.slno).join(","),
    partPick: new Set(c.lines.map((l) => l.partChoice)).size === 1 ? c.lines[0].partChoice : "mixed",
    readyBy: c.lines.every((l) => l.readyBy) ? c.lines.map((l) => l.readyBy!).sort().at(-1)! : "Not covered by plan",
    items: c.lines
      .map((l) => `${l.slno} · ${l.item} · ${km(l.toOffer, 2)} ${l.um ?? ""} left · ready ${l.readyBy ?? "not covered by plan"} · offer ${l.offerOn ?? "–"}${l.offerNos.length ? ` · offers ${l.offerNos.join(", ")}` : " · not offered"}`)
      .join("\n"),
    scheme: c.partAllowed ? `Part inspection (≥ ${limit})` : `Full only (< ${limit})`,
    value: lakh(c.value),
    toOffer: c.toOffer,
    fromStock: c.fromStock,
    fromProduction: c.fromProduction,
    offer: c.offer,
    offerValue: lakh(c.offerValue),
    short: c.short,
  }));

  const lineColumns: SortColumn[] = [
    { key: "priority", label: "Priority", kind: "text", filter: true, tones: { "P1 · armouring started": "critical", P2: "neutral" }, width: "5%" },
    { key: "party", label: "Party / project", kind: "text", filter: true, width: "7%" },
    { key: "contract", label: "Contract / line", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id", width: "6.5%" },
    { key: "verdict", label: "Proposal today", kind: "text", filter: true, tones: TONES, width: "6.5%" },
    { key: "item", label: "Item (unit)", kind: "text", filter: true, width: "9%" },
    { key: "readyBy", label: "Expected ready (full qty)", kind: "date", width: "5.5%" },
    { key: "offerOn", label: "Proposed offer date", kind: "date", width: "5.5%" },
    { key: "qtyOn", label: "Qty on that date", kind: "number", format: "km" },
    { key: "fullDate", label: "Full qty offer date", kind: "date", width: "5.5%" },
    { key: "inspectionText", label: "Inspection", kind: "text", filter: true, tones: { "Inspection required": "neutral", "Inspection waived": "warning" }, width: "6%" },
    { key: "partRule", label: "Part offer rule", kind: "text", filter: true, tones: { "Part offer acceptable": "good", "Part offer not acceptable": "warning" }, width: "6%" },
    { key: "offerStatus", label: "Offer status", kind: "text", filter: true, tones: { "Not offered": "warning", "Part offered": "neutral" } },
    { key: "offerNos", label: "Offer nos.", kind: "text" },
    { key: "mcNos", label: "Open MC", kind: "text" },
    { key: "toOffer", label: "Left to offer", kind: "number", format: "km" },
    { key: "fromStock", label: "Own MC stock", kind: "number", format: "km" },
    { key: "clientStock", label: "Same client stock (item)", kind: "number", format: "km" },
    { key: "itemStock", label: "All stock (item)", kind: "number", format: "km" },
    { key: "offer", label: "Offer qty today", kind: "number", format: "km" },
    { key: "notes", label: "Notes", kind: "text", width: "10%" },
  ];
  const lineRows = contracts.flatMap((c) =>
    c.lines.map((l) => ({
      key: `${l.contractNo}_${l.slno}`,
      id: itemId(l.contractNo, l.slno),
      contract: `${l.contractNo} / ${l.slno}`,
      contractNo: l.contractNo,
      slno: l.slno,
      priority: l.priority === 1 ? "P1 · armouring started" : "P2",
      party: who.get(c.contractNo) ?? null,
      partChoice: l.partChoice,
      inspection: l.inspection,
      inspectionText: INSPECTION_LABEL[l.inspection],
      offerOn: l.offerOn ?? "Not covered by plan",
      offerOnDate: l.offerOn,
      readyBy: l.readyBy ?? "Not covered by plan",
      qtyOn: l.qtyOn,
      fullDate: l.fullDate ?? "Not covered by plan",
      partRule: l.partChoice === "auto" ? `Order value: ${l.partOk ? "part allowed" : "full only"}` : PART_CHOICE_LABEL[l.partChoice],
      verdict: c.verdict,
      item: `${l.item} (${l.um ?? "–"})`,
      mcNos: l.mcNos.join(", "),
      offerStatus: l.offerStatus,
      offerNos: l.offerNos.join(", "),
      toOffer: l.toOffer,
      fromStock: l.fromStock,
      clientStock: l.clientStock,
      itemStock: l.itemStock,
      offer: l.offerNow,
      notes: [
        l.dateNote,
        l.pv?.note,
        l.raisedInApp > 0 ? `Raised in app: ${l.raisedInApp} (waiting for ERP)` : "",
        l.requested ? `Request in SFG: ${l.requested}` : "",
        l.prodOrders.length ? `Production orders: ${l.prodOrders.slice(0, 2).map((p) => p.prodOrder).join(", ")}${l.prodOrders.length > 2 ? ` +${l.prodOrders.length - 2} more` : ""}` : "No production order recorded",
        l.noReadyDate.length ? `No ready date: ${l.noReadyDate.join(", ")}` : "",
      ].filter(Boolean).join(" · "),
    })),
  );

  const readinessColumns: SortColumn[] = [
    { key: "status", label: "Status", kind: "text", filter: true, tones: { "Not ready by inspection": "critical", "Ready for inspection": "good", "Inspection done": "neutral" } },
    { key: "owner", label: "Account holder", kind: "text", filter: true },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "contract", label: "Contract / line", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id" },
    { key: "item", label: "Item", kind: "text", filter: true },
    { key: "offerNo", label: "Offer no.", kind: "text" },
    { key: "offerDate", label: "Offered on", kind: "date" },
    { key: "inspectionOn", label: "Inspection date", kind: "date" },
    { key: "qtyOffered", label: "Offered", kind: "number", format: "km" },
    { key: "qtyInspected", label: "Inspected", kind: "number", format: "km" },
    { key: "balance", label: "To inspect", kind: "number", format: "km" },
    { key: "available", label: "Material by then", kind: "number", format: "km" },
    { key: "short", label: "Short", kind: "number", format: "km" },
    { key: "readyBy", label: "Expected ready", kind: "date" },
  ];
  const readinessRows = readiness.map((r) => {
    const party = partyOrProject(r.party, r.poNo);
    const to = r.owner ? whatsapp[r.owner] : undefined;
    const text = `Offer ${r.offerNo} – ${r.contractNo} / ${r.slno}, ${party ?? ""}, ${r.item}: inspection on ${r.inspectionOn ?? "date not given"} needs ${km(r.need, 2)} ${r.um ?? ""}, only ${km(r.available, 2)} ready by then (short ${km(r.short, 2)}). Expected ready: ${r.readyBy ?? "not covered by plan"}. Please reschedule the inspection with the client or tell the plant.`;
    return {
      key: `${r.offerNo}_${r.contractNo}_${r.slno}`,
      id: itemId(r.contractNo, r.slno),
      contract: `${r.contractNo} / ${r.slno}`,
      status: r.done ? "Inspection done" : r.ready ? "Ready for inspection" : "Not ready by inspection",
      qtyOffered: r.qtyOffered,
      qtyInspected: r.qtyInspected,
      owner: r.owner,
      party,
      item: `${r.item} (${r.um ?? "–"})`,
      offerNo: r.offerNo,
      offerDate: r.offerDate,
      inspectionOn: r.inspectionOn ?? "Not given",
      balance: r.balance,
      available: r.done ? null : r.available,
      short: r.done ? null : r.short,
      readyBy: r.done ? "" : r.readyBy ?? "Not covered by plan",
      waLink: r.done || r.ready ? null : whatsappLink(to, text),
      waTo: to ?? null,
    };
  });

  const raisedColumns: SortColumn[] = [
    { key: "contract", label: "Contract / line", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id" },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "mcNo", label: "MC no.", kind: "text", filter: true },
    { key: "qty", label: "Qty", kind: "number", format: "km" },
    { key: "offerDate", label: "Offer date", kind: "date" },
    { key: "stockFrom", label: "Stock from", kind: "text", filter: true },
    { key: "status", label: "Status", kind: "text", filter: true, tones: { "Waiting for ERP": "warning", "In the ERP copy": "good", Cancelled: "neutral" } },
    { key: "raisedBy", label: "Raised by", kind: "text", filter: true },
    { key: "raisedAt", label: "Raised (IST)", kind: "date" },
    { key: "note", label: "Note", kind: "text" },
  ];
  const partyOf = who;
  const raisedRows = entries.map((e) => ({
    key: e.id,
    id: itemId(e.contractNo, e.slno),
    contract: `${e.contractNo} / ${e.slno}`,
    party: partyOf.get(e.contractNo) ?? null,
    mcNo: e.mcNo,
    qty: e.qty,
    offerDate: e.offerDate.toISOString().slice(0, 10),
    stockFrom: e.stockFrom,
    status: e.cancelledAt ? "Cancelled" : e.inErp ? "In the ERP copy" : "Waiting for ERP",
    raisedBy: e.raisedBy,
    raisedAt: new Date(e.raisedAt.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16).replace("T", " "),
    note: e.note,
  }));

  const poColumns: SortColumn[] = [
    { key: "prodOrder", label: "Production order", kind: "text", href: `/${plant}/factory/orders` },
    { key: "contract", label: "Contract / line", kind: "text", href: `/${plant}/factory/items`, hrefKey: "id" },
    { key: "party", label: "Party / project", kind: "text", filter: true },
    { key: "verdict", label: "Proposal", kind: "text", filter: true, tones: TONES },
    { key: "stage", label: "Stage", kind: "text", filter: true },
    { key: "kmLeft", label: "km left", kind: "number", format: "km" },
    { key: "readyOn", label: "Ready on (Club & Run)", kind: "date" },
    { key: "counted", label: "In this offer", kind: "text", filter: true, tones: { Counted: "good", "Not counted": "neutral" } },
    { key: "why", label: "Why", kind: "text", filter: true },
  ];
  const poRows = contracts
    .flatMap((c) =>
      c.lines.flatMap((l) =>
        l.prodOrders.map((p) => ({
          key: `${p.prodOrder}_${l.contractNo}_${l.slno}`,
          prodOrder: p.prodOrder,
          id: itemId(l.contractNo, l.slno),
          contract: `${l.contractNo} / ${l.slno}`,
          party: who.get(c.contractNo) ?? null,
          verdict: c.verdict,
          stage: p.stage ?? "Not in plan",
          kmLeft: p.kmLeft,
          readyOn: p.readyOn,
          counted: p.counted ? "Counted" : "Not counted",
          why: p.why,
        })),
      ),
    );

  return (
    <FactoryShell
      plant={plant}
      page="/offers"
      wide
      title="Inspection offers to raise"
      subtitle={`Raised today ${today} for inspection by ${inspectionDay} (${rules.callLeadDays} days ahead). Stock on open MCs plus Club & Run's ready dates; ERP pulled ${pulledAt ? dateTime(pulledAt) : "–"} IST; PV index and factors read ${pvPulledAt ? dateTime(pvPulledAt) : "–"} IST.`}
    >
      <PlanToggle live={planInfo.live} asOf={planInfo.asOf ? (planInfo.live ? `${dateTime(planInfo.asOf)} IST` : planInfo.asOf.toISOString().slice(0, 10)) : "– (no snapshot yet)"} />
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-5">
        <Stat label="Contracts to offer today" value={int(raise.length)} />
        <Stat label="Offer qty" value={km(raise.reduce((a, c) => a + c.offer, 0), 1)} unit="km" />
        <Stat label="Offer value" value={km(raise.reduce((a, c) => a + c.offerValue, 0) / 1e7, 2)} unit="₹ Cr" />
        <Stat label="Held for a better PV date" value={int(held.length)} tone={held.length ? "warning" : undefined} />
        <Stat label={`Under ${limit}, waiting for full qty`} value={int(waiting.length)} tone={waiting.length ? "warning" : undefined} />
      </div>
      <Panel id="whatsapp" title="Account holders' WhatsApp" subtitle="For offers not ready by their inspection date. Digits with the country code; a 10-digit no. gets 91. Without a no., WhatsApp opens and you pick the contact." glyph="list">
        <WhatsAppForm owners={owners} numbers={whatsapp} canEdit={!!me?.can("rules")} />
      </Panel>
      <Panel id="rules" title="Offer rules" subtitle={`Days between raising the call and the inspection, and the order value from which a part offer may be raised. ${rulesSaved ? `Saved by ${rulesSaved.by ?? "–"}, ${dateTime(rulesSaved.at)} IST.` : "Not saved yet: the defaults apply."}`} glyph="list">
        <OfferRulesForm plant={plant} rules={rules} canEdit={!!me?.can("rules")} />
      </Panel>
      <OffersViews
        initialFilters={initialFilters}
        canEditLines={!!me?.can("offers")}
        today={today}
        start={sp.view === "lines" || sp.view === "prod-orders" || sp.view === "raised" || sp.view === "readiness" ? sp.view : "contracts"}
        views={[
          {
            key: "contracts",
            label: "By contract",
            note: `A contract of ${limit} or more is proposed under the part inspection scheme with whatever is ready; a smaller one only when every open line can be offered in full. Order value = rate × ordered qty. Variable-price lines whose PV is fixed by the offer date are offered on their favourable date (highest PV of the circular or provisional index months, up to the schedule end).`,
            columns: contractColumns,
            rows: contractRows,
          },
          {
            key: "lines",
            label: "Offer lines",
            note: `Every contract line with qty left to offer, with its proposed offer date: the first date its qty is in stock or ready by the inspection after it (all of it when a part offer is not allowed), moved to the favourable PV date for variable-price lines. Part offer: acceptable offers what is ready, not acceptable only the full qty; as per order value follows the contract (${limit} or more: part allowed).`,
            columns: lineColumns,
            rows: lineRows,
          },
          {
            key: "prod-orders",
            label: "Production orders",
            note: `Every production order recorded against a proposed line, its stage and km left in this plant, and Club & Run's ready date. Only km left ready by ${inspectionDay} counts in the offer.`,
            columns: poColumns,
            rows: poRows,
          },
          {
            key: "readiness",
            label: "Offers vs readiness",
            note: "Every offer raised in the ERP, inspection done or pending. Done ones are listed for reference only: not checked and no message. Pending ones are checked against the line's MC stock (less inspected, not billed) plus production ready by the inspection date. Where it is short, WhatsApp opens with a message to the account holder: you check it and press send.",
            columns: readinessColumns,
            rows: readinessRows,
          },
          {
            key: "raised",
            label: "Raised in app",
            note: "Inspection offers raised from this app. The ERP is not written: raise the same offer in the ERP. An entry counts against its line until an ERP copy taken after it shows the offer.",
            columns: raisedColumns,
            rows: raisedRows,
          },
        ]}
      />
    </FactoryShell>
  );
}
