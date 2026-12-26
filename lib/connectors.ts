import { db } from "./db.ts";

// Every scheduled sync of the app, each with an On / Off switch on the Connectors page (user, 18-Dec-26). Off = the job's
// route answers "switched off" and does nothing until it is switched on again. Kept as one setting: the keys switched off.
export const CONNECTORS = [
  { key: "cards", label: "SFG and card sources", path: "/api/jobs/cards", what: "Order lines, BOM, drums and stock from SFG for Club & Run and the cards" },
  { key: "club-run", label: "Club & Run (Kharagpur)", path: "/api/jobs/cards", what: "After each SFG sync, Run Club & Run proposes lots for the orders in no lot; the MD approves them" },
  { key: "dhulagori-sync", label: "Poly Park ERP and Grid", path: "/api/jobs/dhulagori-sync", what: "Poly Park's ERP and Grid runs" },
  { key: "order-chain", label: "Sales chain", path: "/api/jobs/order-chain", what: "Sales chain from SFG, the ERP item master and the Bobbin Log sheet" },
  { key: "order-mail", label: "Order mailbox", path: "/api/jobs/order-mail", what: "Order copies and MC mails from the order mailbox" },
  { key: "master-sheets", label: "Master sheets", path: "/api/jobs/master-sheets", what: "Master tables from the Power BI Master Data sheet" },
  { key: "daily-refresh-allocate", label: "Tender daily refresh and allocation", path: "/api/sync/daily-refresh-allocate", what: "Smartsheet refresh, allocation, Google Sheets, supply history, logistics, recost" },
  { key: "mail-trail", label: "Mail trail per order", path: "/api/jobs/mail-trail", what: "Mail documents of each order (PO, MC, DI, invoice …) from the Mail Documents – Mapping Guideline sheet, every hour" },
  { key: "sheets-sync", label: "Google Sheets daily copy", path: "/api/jobs/sheets-sync", what: "Every Google Sheet the desks read (sales contract, MC, inspection offers, masters, rates), once a day" },
  { key: "quote-price-move", label: "Quotation price move", path: "/api/sync/quote-price-move", what: "Aluminium price, contract close and the price-move rules" },
  { key: "enquiry-mail", label: "Enquiry mails", path: "/api/jobs/enquiry-mail", what: "New mails linked to enquiries or made pending enquiries" },
  { key: "enquiry-mailbox", label: "Enquiry mailboxes", path: "/api/jobs/enquiry-mailbox", what: "Enquiry threads read from Laser's own mailboxes (ENQUIRY_MAILBOXES), linked to their dockets with their files" },
  { key: "enquiry-followup", label: "Enquiry WhatsApp follow-up", path: "/api/jobs/enquiry-followup", what: "One enquiry per person asked on WhatsApp, replies read" },
  { key: "tender-costing", label: "Costing sheet links", path: "/api/jobs/tender-costing", what: "Each docket's costing attachment link from Google Sheets" },
  { key: "smartsheet-attachments", label: "Smartsheet attachments", path: "/api/jobs/smartsheet-attachments", what: "Smartsheet attachments annexed to their dockets" },
  { key: "pending-dockets", label: "Pending dockets", path: "/api/jobs/pending-dockets", what: "Items proposed and draft costing made for unquoted dockets" },
  { key: "auto-cost", label: "Automatic AI costing", path: "/api/jobs/auto-cost", what: "AI costing batches of pending, then quoted dockets" },
  { key: "pending-docs", label: "Pending dockets documents", path: "/api/jobs/pending-docs", what: "GTP, CSD, drum drawing and AI costing sheet of every pending docket line" },
  { key: "item-masters", label: "Item documents master", path: "/api/jobs/item-masters", what: "Standard GTP, CSD and drum drawing of every ERP item; GA of every drum size" },
  { key: "costing-compare", label: "Costing compare", path: "/api/jobs/costing-compare", what: "AI costing against the costing team's sheet" },
  { key: "costing-files", label: "Costing files", path: "/api/jobs/costing-files", what: "Costing files on the office share" },
  { key: "marketing-tenders", label: "Marketing tenders", path: "/api/marketing/tenders/sync", what: "New and changed tenders pushed from the office" },
  { key: "dist-flags", label: "Distribution rule check", path: "/api/jobs/dist-flags", what: "Distribution Projects rule check" },
  { key: "dist-reminder", label: "Distribution reminder", path: "/api/jobs/dist-reminder", what: "Distribution Projects daily reminder" },
  { key: "drum-purchase", label: "Drum purchase", path: "/api/jobs/drum-purchase", what: "ERP stock and drum production movements" },
  { key: "escalation-reminder", label: "Escalation reminder", path: "/api/jobs/escalation-reminder", what: "Daily mail and WhatsApp reminder of late POs escalated and not confirmed" },
  { key: "allocate-enquiries", label: "Enquiry allocation", path: "/api/jobs/allocate-enquiries", what: "New Smartsheet enquiries allocated by the allocation rule" },
  { key: "dispatch-notice", label: "Dispatch intimation", path: "/api/jobs/dispatch-notice", what: "Dispatch notice to clients after invoicing" },
  { key: "khg-replay", label: "Cable mfg unit sheet replay", path: "/api/jobs/khg-replay", what: "The website's own changes put back on the copied Cable mfg unit sheets" },
  { key: "khg-search", label: "Capital goods vendor search", path: "/api/jobs/khg-search", what: "Automatic vendor search of the Capital goods app" },
  { key: "maker-supplies", label: "Makers' supplies", path: "/api/jobs/maker-supplies", what: "Other makers' public websites read for whom they supplied" },
  { key: "market-awards", label: "Market awards", path: "/api/jobs/market-awards", what: "Daily search for new awards" },
  { key: "tender-winners", label: "Tender winners", path: "/api/jobs/tender-winners", what: "Who won the tenders we quoted for" },
  { key: "tender-auto-app", label: "Automatic APP (tender desk)", path: "/api/jobs/tender-auto-app", what: "APP set to Yes or No on tenders the AI marked relevant: our product and 10 km or more is Yes; the unclear ones are left to a person" },
  { key: "gem-results", label: "GeM results (tender desk)", path: "/api/jobs/gem-results", what: "Status, L1, L2 and our rank of the GeM tenders we participated in, read from GeM's public pages; what a person typed is never overwritten" },
  { key: "cert-requests", label: "Certificate requests", path: "/api/jobs/cert-requests", what: "A request line for each past supply without a performance certificate, once a day; nothing is sent" },
] as const;

export type ConnectorKey = (typeof CONNECTORS)[number]["key"];
export const CONNECTORS_OFF = "connectors_off";

export async function offConnectors(): Promise<string[]> {
  const v = (await db.setting.findUnique({ where: { key: CONNECTORS_OFF }, select: { value: true } }))?.value;
  return Array.isArray(v) ? v.map(String) : [];
}

/** The reply of a switched-off job (HTTP 200, so the scheduler does not alert), or null when it may run. */
export async function switchedOff(key: ConnectorKey): Promise<Response | null> {
  if (!(await offConnectors()).includes(key)) return null;
  const label = CONNECTORS.find((c) => c.key === key)!.label;
  return Response.json({ ok: true, success: true, skipped: `${label} is switched off on the Connectors page` });
}

/** Switch one connector on or off; the admin and the developers only (checked by the caller). */
export async function setConnector(key: string, on: boolean, actor: string) {
  if (!CONNECTORS.some((c) => c.key === key)) throw new Error("Unknown connector");
  const off = new Set(await offConnectors());
  if (on) off.delete(key);
  else off.add(key);
  const value = [...off];
  await db.setting.upsert({ where: { key: CONNECTORS_OFF }, create: { key: CONNECTORS_OFF, value, updatedBy: actor }, update: { value, updatedBy: actor } });
}
