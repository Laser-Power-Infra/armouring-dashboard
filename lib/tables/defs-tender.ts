import { Prisma } from "../generated/prisma/client.ts";
import { rolesWith } from "../access/roles.ts";
import type { ColumnDef, RowsTableDef, SqlTableDef } from "./defs.ts";
import type { PageSize, Row } from "./shared.ts";

// Tables of the enquiry → quotation pages merged from laser-tender (LASERPOWER ENQUIRY), 11-Dec-26. Registered in TABLES
// (defs.ts) by one spread. Same columns as laser-tender's pages (app/page.tsx, lib/reports.ts, app/enquiries/mails,
// app/quotations/price-move is in defs-price-move.ts); its own table components are not used (docs/order-chain-merge-base.md).
// Company level and commercial: signed-in readers only (roles: []). The tables are the migration
// 20261211120000_laser_tender_enquiry copies, filled by scripts/tender-copy.ts.

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", search: true, ...o });
const num = (key: string, label: string): ColumnDef => ({ key, label, kind: "number", format: "plain" });
const dayCol = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });
const hidden = (key: string): ColumnDef => ({ key, label: key, kind: "number", hidden: true });
/** A day column's value: the date as YYYY-MM-DD text. */
const ymd = (col: string) => Prisma.raw(`to_char(${col}, 'YYYY-MM-DD')`);
/** A number kept as text ("1,234.5", "12%"), as laser-tender app/sales-contract/page.tsx:75-81 parseNumeric; anything else NULL. */
const textNum = (col: string) => {
  const v = `rtrim(replace(btrim("${col}"), ',', ''), '%')`;
  return Prisma.raw(`(CASE WHEN ${v} ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' THEN ${v}::float8 END)`);
};
/** A date kept as text, "7-May-2026" / "1-June-26", as YYYY-MM-DD; anything else, or no such day, NULL (never an error). */
const textDay = (col: string) => {
  const part = (n: number) => `split_part(btrim("${col}"), '-', ${n})`;
  const m = `((position(lower(left(${part(2)}, 3)) in 'janfebmaraprmayjunjulaugsepoctnovdec') + 2) / 3)`;
  const y = `(CASE WHEN length(${part(3)}) = 2 THEN 2000 + ${part(3)}::int ELSE ${part(3)}::int END)`;
  return Prisma.raw(`(CASE WHEN btrim("${col}") ~ '^[0-9]{1,2}-[A-Za-z]{3,9}-([0-9]{2}|(19|20)[0-9]{2})$'
      AND position(lower(left(${part(2)}, 3)) in 'janfebmaraprmayjunjulaugsepoctnovdec') % 3 = 1 THEN
    CASE WHEN ${part(1)}::int BETWEEN 1 AND extract(day FROM make_date(${y}, ${m}, 1) + interval '1 month - 1 day')
      THEN to_char(make_date(${y}, ${m}, ${part(1)}::int), 'YYYY-MM-DD') END END)`);
};

const def = (d: Omit<SqlTableDef, "roles" | "defaultSize"> & { defaultSize?: PageSize; roles?: readonly string[] }): SqlTableDef => ({ defaultSize: 25, roles: [], ...d });
const rowsDef = (d: Omit<RowsTableDef, "roles" | "defaultSize"> & { defaultSize?: PageSize; roles?: readonly string[] }): RowsTableDef => ({ defaultSize: 25, roles: [], ...d });
/** Asset pages: laser-tender kept them to its ASSET role and admins; here the asset role and the roles that may view everything. */
const ASSET_ROLES = [...new Set([...rolesWith("view.asset"), ...rolesWith("view.all")])];
/** The company copy (Kharagpur's database) and loaders, imported inside `rows` so the plain table tests do not load the database. */
const kgpDb = async () => (await import("../db.ts")).db;

/** A header of a Google Sheet tab as a column key: letters and digits only, camel-cased. */
export const keyOf = (header: string) =>
  header
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join("") || "col";

/**
 * A page straight from one synced Google Sheet tab (sheet_snapshot), as laser-tender's snap(): its headers as columns,
 * in sheet order (`newestFirst`: highest row first, for appended form responses). `labels` renames a header on the page.
 */
function snap(name: string, title: string, sheet: string, tab: string, headers: string[], o: { newestFirst?: boolean; labels?: (h: string) => string; roles?: readonly string[] } = {}): SqlTableDef {
  const keys = headers.map(keyOf);
  if (new Set(keys).size !== keys.length) throw new Error(`${name}: two headers give the same key`);
  const cols = headers.map((h, i) => Prisma.sql`data->>${h} AS ${Prisma.raw(`"${keys[i]}"`)}`);
  return def({
    name,
    title,
    source: () => Prisma.sql`(SELECT row_no AS "rowNo", ${Prisma.join(cols)} FROM sheet_snapshot WHERE sheet_key = ${sheet} AND tab_name = ${tab}) t`,
    columns: [hidden("rowNo"), ...headers.map((h, i) => text(keys[i], o.labels ? o.labels(h) : h))],
    defaultOrder: Prisma.raw(`"rowNo" ${o.newestFirst ? "DESC" : "ASC"}`),
    defaultSort: null,
    tiebreak: Prisma.sql`"rowNo" ASC`,
    ...(o.roles ? { roles: o.roles } : {}),
  });
}

/** An ERP dump tab of the TENDER DUMP sheet (laser-tender's dump()): newest first by `dateCol` ("21-dec-2018"; anything else sorts last). */
function dump(name: string, title: string, tab: string, dateCol: string, headers: string[]): SqlTableDef {
  const keys = headers.map(keyOf);
  const cols = headers.map((h, i) => Prisma.sql`data->>${h} AS ${Prisma.raw(`"${keys[i]}"`)}`);
  return def({
    name,
    title,
    source: () => Prisma.sql`(
      SELECT row_no AS "rowNo", CASE WHEN data->>${dateCol} ~* '^[0-9]{1,2}-[a-z]{3}-[0-9]{4}$' THEN to_char(to_date(data->>${dateCol}, 'DD-Mon-YYYY'), 'YYYY-MM-DD') END AS "day",
             ${Prisma.join(cols)}
      FROM sheet_snapshot WHERE sheet_key = 'TENDER_DUMP' AND tab_name = ${tab}) t`,
    columns: [hidden("rowNo"), dayCol("day", "Date"), ...headers.map((h, i) => text(keys[i], h))],
    defaultOrder: Prisma.sql`"day" DESC NULLS LAST`,
    defaultSort: { key: "day", dir: "desc" },
    tiebreak: Prisma.sql`"rowNo" ASC`,
  });
}

/** A computed table from plain records: every value as text or number, keys as the columns give them. */
const cells = (cols: ColumnDef[], r: Record<string, unknown>): Row =>
  Object.fromEntries(cols.map((c) => [c.key, typeof r[c.key] === "number" ? (r[c.key] as number) : r[c.key] == null || r[c.key] === "" ? null : String(r[c.key])]));
const logistics = (name: string, title: string, view: keyof typeof import("../tender/logistics-data.ts").LOGISTICS, columns: ColumnDef[], defaultSort: RowsTableDef["defaultSort"] = null) =>
  rowsDef({
    name,
    title,
    columns,
    defaultSort,
    rows: async () => {
      const { LOGISTICS, todayIst } = await import("../tender/logistics-data.ts");
      const list = (await LOGISTICS[view](await kgpDb(), todayIst())) as unknown as Record<string, unknown>[];
      return list.map((r) => cells(columns, { ...r, diNos: Array.isArray(r.diNos) ? (r.diNos as string[]).join(", ") : r.diNos }));
    },
  });
const BOOK_TONES = { Laser: "accent", "Laser booking": "accent", Customer: "neutral", "Check terms": "warning" } as const;

// The Car Maintenance sheet (sync key CAR_MAINTENANCE): its other tabs, columns in sheet order (laser-tender app/asset/cars).
// merge: another tab of the same kind shown in this one, its headers renamed. A column the sheet adds later is shown after ours (columnsFor).
type CarTab = { name: string; tab: string; title: string; cols: readonly string[]; merge?: { tab: string; rename: Readonly<Record<string, string>> } };
const CAR_TABS = [
  { name: "tq-car-new-service", tab: "NEW SERVICE RECORD", title: "New service record", cols: ["SL NO", "CAR MODEL", "REG NO.", "LAST SERVICE DATE", "NEXT SERVICE DATE", "REMARKS", "Contact No. & Name", "Service Workshop Location", "RSA NUMBER"] },
  { name: "tq-car-old-service", tab: "OLD SERVICE RECORD", title: "Old service record", cols: ["Car Model", "RC NO.", "WORK", "PICK UP\nDATE", "KM", "NEXT SERVICING", "RETURN DATE", "AMOUNT", "REMARKS", "INSURANCE CLAIM BY DRIVER", "year", "periodic service", "VENDOR", "CONTACT NO", "Owner of the Car", "Location", "From tab"],
    merge: { tab: "Sheet4", rename: { "JOB DETAILS": "WORK", "LASE SERVICE DATE": "PICK UP\nDATE" } } },
  { name: "tq-car-service-cost", tab: "Pivot Table 1", title: "Service cost by year", cols: ["Car Model", "periodic service", "2022", "2023", "2024", "2025", "Grand Total"] },
  { name: "tq-car-problem", tab: "CAR PROBLEM", title: "Car problem", cols: ["col_1", "PROBLEM NOTED", "col_3", "col_4", "col_5", "col_6", "col_7"] },
  { name: "tq-car-frequency", tab: "Sheet3", title: "Service frequency (old register)", cols: ["Car Model", "RC NO.", "Owner of the Car", "Location", "Year of Purchase Shyamasree", "Policy No. (Shyamasree)", "Insurace expired on Shyamasree", "ROAD TAX PAID UP", "last Service", "km", "Frequency", "Exp. 18-19", "col_13", "col_14"] },
  { name: "tq-car-allotment", tab: "Sheet13", title: "Car allotment by department", cols: ["CAR MODEL", "REGISTRATION NO.", "USED BY", "DEPT"] },
  { name: "tq-car-vendor", tab: "SERVICE VENDOR", title: "Service vendor", cols: ["Car Model", "RC NO.", "Owner of the Car", "Location", "VENDOR", "VENDOR_2", "VENDOR_3", "#N/A"] },] as const satisfies readonly CarTab[];
/** "col_7" (a column with no header in the sheet) → "Column G". */
const colLabel = (h: string) => h.replace(/^col_(\d+)$/, (m, n) => (Number(n) <= 26 ? `Column ${String.fromCharCode(64 + Number(n))}` : m)).replace(/\n/g, " ");
const carTab = (t: CarTab): RowsTableDef => {
  const columns = t.cols.map((h) => text(keyOf(h), colLabel(h)));
  /** The tab's records by header (the merged tab's headers renamed), as laser-tender app/asset/cars/page.tsx:48-53. */
  const records = async () => {
    const db = await kgpDb();
    const tabs = [t.tab, t.merge?.tab ?? t.tab];
    const raw = await db.$queryRaw<{ tab_name: string; data: Record<string, string> }[]>`
      SELECT tab_name, data FROM sheet_snapshot WHERE sheet_key = 'CAR_MAINTENANCE' AND tab_name = ANY(${tabs}) ORDER BY tab_name <> ${t.tab}, row_no`;
    return raw.map((r) => ({
      ...Object.fromEntries(Object.entries(r.data).map(([k, v]) => [r.tab_name === t.merge?.tab ? (t.merge.rename[k] ?? k) : k, v])),
      ...(t.merge ? { "From tab": r.tab_name } : {}),
    }));
  };
  /** Headers the sheet added later, after ours, sorted (laser-tender app/asset/cars/page.tsx:54); one whose key we already show is left out. */
  const extra = (recs: Record<string, unknown>[]) => {
    const seen = new Set(columns.map((c) => c.key));
    const out: string[] = [];
    for (const h of [...new Set(recs.flatMap((r) => Object.keys(r)))].sort()) {
      if (seen.has(keyOf(h))) continue;
      seen.add(keyOf(h));
      out.push(h);
    }
    return out;
  };
  return rowsDef({
    name: t.name,
    title: t.title,
    columns,
    columnsFor: async () => [...columns, ...extra(await records()).map((h) => text(keyOf(h), colLabel(h)))],
    defaultSort: null,
    roles: ASSET_ROLES,
    rows: async () =>
      (await records()).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [keyOf(k), v == null || v === "" ? null : String(v)]))),
  });
};

/** Raw materials with a rate on the enquiry (laser-tender home "Raw Materials / Rate (₹/kg)"). */
const RM_RATES: [string, string][] = [
  ["Al", "aluminiumPrice"], ["Al Alloy", "aluminiumAlloyPrice"], ["Cu", "copperTapePrice"], ["Semicon", "extrudedSemiconductivePrice"],
  ["XLPE", "htXlpePrice"], ["ST-2", "pvcTypeSt2Price"], ["Steel", "galvanisedSteelFlatStripPrice"], ["Filler", "fillerPrice"],
];
const rmRates = Prisma.raw(
  `nullif(concat_ws(' | ', ${RM_RATES.map(([l, c]) => `CASE WHEN t."${c}" IS NOT NULL THEN '${l}: ' || t."${c}" END`).join(", ")}), '')`,
);
/** App-edited fields (SmartsheetTender) win over the synced enquiry (laser-tender lib/enquiryRead.ts). */
const edited = (tCol: string, eCol: string) => Prisma.raw(`coalesce(nullif(btrim(t."${tCol}"), ''), nullif(btrim(e.${eCol}), ''))`);

const ITEM_COSTING_COLS = ["Item ID", "ENQ Docket", "Party", "Utility", "Quotation No", "Party item name", "ERP item", "ERP code", "Qty (km)", "Category", "Design basis (Claude)",
  "Touhid key", "RM cost/km (Claude)", "RM cost/km (Touhid)", "RM kg/km total (Claude)", "RM kg/km total (Touhid)", "Drum/km (Claude - input)", "Drum/km (Touhid)", "Extra cons %",
  "MFG % (Claude)", "MFG % (Touhid)", "PROF % (Claude)", "PROF % (Touhid)", "1st EXW/km (Claude)", "1st EXW/km (Touhid)", "Intt % (Claude)", "Intt % (Touhid)", "Insp % (Claude)",
  "Insp % (Touhid)", "TTR % (Claude)", "TTR % (Touhid)", "EXW/km (Claude)", "EXW/km (Touhid)", "Diff EXW/km (Claude - Touhid)", "Diff %", "Freight/km (Claude - input)",
  "Freight/km (Touhid)", "Price incl freight/km (Claude)", "GST %", "Price incl GST & freight/km (Claude)", "Price incl GST & freight/km (Touhid)", "Total value (Claude)",
  "Total value (Touhid, at enquiry qty)"];
const TYPE_TEST_COLS = ["Sr No", "Laboratory", "Test Certificate No", "Cable/Conductor Size", "Type", "Voltage Grade", "Issued", "Expire", "Cerificate Available", "ERP Code",
  "Item Name", "Item Level 3 Name", "File No", "Hard copy"];

export const TENDER_TABLES = {
  // laser-tender home: every enquiry, its app-edited fields from SmartsheetTender.
  "tq-enquiries": def({
    name: "tq-enquiries",
    title: "Enquiries",
    source: () => Prisma.sql`(
      SELECT btrim(e.docket_no) AS "docketNumber", ${ymd("e.enquiry_date")} AS "enquiryDate", nullif(btrim(e.party_name), '') AS "partyName",
             nullif(btrim(e.utility), '') AS "utility", nullif(btrim(e.quotation_no), '') AS "quotationNumber", t."contractNo" AS "contractNo",
             -- laser-tender app/page.tsx:100-111,157-163: a contract makes it "Awarded", whatever was set.
             CASE WHEN nullif(btrim(t."contractNo"), '') IS NOT NULL THEN 'Awarded' ELSE nullif(btrim(t."LostStillScope"), '') END AS "lostStillScope", ${ymd("e.quotation_date")} AS "quotationDate", nullif(btrim(e.account_holder), '') AS "accountHolder",
             t."allocatedTo" AS "allocatedTo", t.status AS "status", ${edited("emailId", "enquiry_from_email")} AS "emailId",
             ${edited("emailSubjectLine", "email_subject")} AS "emailSubjectLine", ${edited("contactNo", "enquiry_contact_no")} AS "contactNo",
             t."reverseAuctionApplicable" AS "reverseAuction", t."cvaValue" AS "cvaValue", nullif(btrim(e.enquiry_category), '') AS "tenderPurchase",
             t."proposedErpItemName" AS "itemName", t."proposedQty" AS "tenderQty", t."attachmentUrl" AS "attachment", t."priceBasis" AS "priceBasis",
             ${rmRates} AS "rawMaterials"
      FROM enquiry e LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no)
      WHERE e.deleted_at IS NULL) t`,
    columns: [
      dayCol("enquiryDate", "Enquiry Date"),
      text("partyName", "Party Name"),
      text("docketNumber", "Docket Number"),
      text("utility", "Location / Utility"),
      text("quotationNumber", "Quotation Number"),
      text("contractNo", "Contract Number"),
      text("lostStillScope", "Lost / Still Scope", { search: false, tones: { Awarded: "good", Lost: "warning", "Still Scope": "neutral" } }),
      dayCol("quotationDate", "Quotation Date"),
      text("accountHolder", "Account Holder"),
      text("allocatedTo", "Allocated To"),
      text("status", "Status"),
      text("emailId", "Email Id"),
      text("emailSubjectLine", "Email Subject Line"),
      text("contactNo", "Contact No"),
      text("reverseAuction", "Reverse Auction", { search: false }),
      text("cvaValue", "CVA Value", { search: false }),
      text("tenderPurchase", "Tender / Purchase / Budgetary / Laser Tender", { search: false }),
      text("itemName", "Item Name"),
      text("tenderQty", "Tender Qty", { search: false }),
      text("attachment", "Attachment", { search: false }),
      text("priceBasis", "Price Basis", { search: false }),
      text("rawMaterials", "Raw Materials / Rate (₹/kg)", { search: false }),
    ],
    defaultOrder: Prisma.sql`"enquiryDate" DESC NULLS LAST`,
    defaultSort: { key: "enquiryDate", dir: "desc" },
    tiebreak: Prisma.sql`"docketNumber" DESC`,
  }),
  // app/enquiries/mails: one list, the page's views are the Status filter.
  "tq-enquiry-mails": def({
    name: "tq-enquiry-mails",
    title: "Enquiry mails",
    source: () => Prisma.sql`(
      SELECT thread_id AS "threadId", to_char(mail_date, 'YYYY-MM-DD HH24:MI') AS "mailDate",
             CASE status WHEN 'review' THEN 'To review' WHEN 'created' THEN 'Created' WHEN 'linked' THEN 'Linked' WHEN 'new' THEN 'Waiting'
               WHEN 'ignored' THEN 'Ignored' ELSE status END AS "status",
             first_from AS "from", subject, msg_count AS "messages", attach_names AS "files", docket_no AS "enquiry", reason AS "why",
             attach_links AS "links", candidates::text AS "candidates"
      FROM enquiry_mail) t`,
    columns: [
      { key: "mailDate", label: "Mail date", kind: "time" },
      text("status", "Status", { search: false, tones: { "To review": "warning", Created: "good", Linked: "good", Waiting: "neutral", Ignored: "neutral" } }),
      text("from", "From"),
      text("subject", "Subject"),
      { key: "messages", label: "Messages", kind: "number", format: "int" },
      text("files", "Files"),
      text("enquiry", "Enquiry"),
      text("why", "Why"),
      { key: "threadId", label: "Thread", kind: "text", hidden: true },
      // for the mails page's cells and actions (app/enquiry/mails): attachment links, dockets it may belong to (JSON)
      { key: "links", label: "Links", kind: "text", hidden: true },
      { key: "candidates", label: "Candidates", kind: "text", hidden: true },
    ],
    defaultOrder: Prisma.sql`"mailDate" DESC NULLS LAST`,
    defaultSort: { key: "mailDate", dir: "desc" },
    tiebreak: Prisma.sql`"threadId" ASC`,
  }),
  "tq-items": def({
    name: "tq-items",
    title: "Item wise breakup",
    source: () => Prisma.sql`(
      SELECT i.id, i.docket_no AS "docket", e.party_name AS "party", coalesce(nullif(btrim(i.utility), ''), e.utility) AS "utility",
             i.party_item_name AS "partyItemName", i.propose_erp_item AS "proposedErpItem", i.qty::float8 AS "qty", i.unit,
             coalesce(nullif(btrim(i.quotation_no), ''), e.quotation_no) AS "quotationNo"
      FROM enquiry_item i LEFT JOIN enquiry e ON e.docket_no = i.docket_no AND e.deleted_at IS NULL
      WHERE i.deleted_at IS NULL) t`,
    columns: [hidden("id"), text("docket", "Docket"), text("party", "Party"), text("utility", "Utility"), text("partyItemName", "Party item name"),
      text("proposedErpItem", "Proposed ERP item"), num("qty", "Qty"), text("unit", "Unit", { search: false }), text("quotationNo", "Quotation no.")],
    defaultOrder: Prisma.sql`"id" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" DESC`,
  }),
  "tq-no-erp-code": def({
    name: "tq-no-erp-code",
    title: "No ERP code",
    source: () => Prisma.sql`(
      SELECT i.id, i.docket_no AS "docket", e.party_name AS "party", i.party_item_name AS "partyItemName", i.propose_erp_item AS "proposedErpItem",
             i.remarks_of_proposer AS "remarksOfProposer", i.comment_of_md_no_erp_code AS "commentOfMd", i.qty::float8 AS "qty", i.unit
      FROM enquiry_item i LEFT JOIN enquiry e ON e.docket_no = i.docket_no AND e.deleted_at IS NULL
      WHERE i.deleted_at IS NULL AND (coalesce(btrim(i.propose_erp_item), '') = '' OR i.propose_erp_item ILIKE '%NO ERP CODE%')) t`,
    columns: [hidden("id"), text("docket", "Docket"), text("party", "Party"), text("partyItemName", "Party item name"), text("proposedErpItem", "Proposed ERP item"),
      text("remarksOfProposer", "Remarks of proposer"), text("commentOfMd", "Comment of MD Sir"), num("qty", "Qty"), text("unit", "Unit", { search: false })],
    defaultOrder: Prisma.sql`"id" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" DESC`,
  }),
  "tq-quotations": def({
    name: "tq-quotations",
    title: "Quotation history",
    source: () => Prisma.sql`(
      SELECT quotation_no AS "quotationNo", ${ymd("quotation_date")} AS "quotationDate", docket_no AS "docket", party_name AS "party", utility,
             account_holder AS "accountHolder"
      FROM enquiry WHERE deleted_at IS NULL AND coalesce(btrim(quotation_no), '') <> '') t`,
    columns: [text("quotationNo", "Quotation no."), dayCol("quotationDate", "Quotation date"), text("docket", "Docket"), text("party", "Party"),
      text("utility", "Utility"), text("accountHolder", "Account holder")],
    defaultOrder: Prisma.sql`"quotationDate" DESC NULLS LAST`,
    defaultSort: { key: "quotationDate", dir: "desc" },
    tiebreak: Prisma.sql`"docket" DESC`,
  }),
  // The latest rate per raw material and source tab (DAILY RM RATES / DAILY MKT CP carry different prices).
  "tq-rates": def({
    name: "tq-rates",
    title: "Today's rate chart",
    source: () => Prisma.sql`(
      SELECT DISTINCT ON (rm_name, source_tab) rm_name AS "rawMaterial", rate::float8 AS "rate", rate_unit AS "unit", ${ymd("rate_date")} AS "rateDate",
             source_tab AS "sourceTab"
      FROM rm_rate ORDER BY rm_name, source_tab, rate_date DESC) t`,
    columns: [text("rawMaterial", "Raw material"), num("rate", "Rate"), text("unit", "Unit", { search: false }), dayCol("rateDate", "Rate date"), text("sourceTab", "Source tab")],
    defaultOrder: Prisma.sql`"rawMaterial" ASC`,
    defaultSort: { key: "rawMaterial", dir: "asc" },
    tiebreak: Prisma.sql`"sourceTab" ASC`,
    defaultSize: 50,
  }),
  // The ITEM COSTING tab of the Claude costing sheet, newest first; its "Touhid" side is called "As per spec master" on the page.
  "tq-auto-quotation": snap("tq-auto-quotation", "Auto quotation", "CLAUDE_COSTINGS", "ITEM COSTING", ITEM_COSTING_COLS, {
    newestFirst: true,
    labels: (h) => h.replace(/Touhid/g, "As per spec master"),
  }),
  "tq-cost-sheet": def({
    name: "tq-cost-sheet",
    title: "Cost calculation sheet",
    source: () => Prisma.sql`(
      SELECT i.id, r.docket_no AS "docket", r.revision AS "revision", i.it_code AS "item", i.erp_item AS "erpItem", i.qty::float8 AS "qty", i.unit,
             i.bom_id AS "bomId", i.rm_cost::float8 AS "rmCost", i.drum_cost::float8 AS "drumCost", i.freight::float8 AS "freight",
             i.ex_works::float8 AS "exWorks", i.price_ex_gst::float8 AS "priceExGst", i.gst::float8 AS "gst", i.price_incl_gst::float8 AS "priceInclGst"
      FROM item_costing i JOIN costing_run r ON r.id = i.run_id) t`,
    columns: [hidden("id"), text("docket", "Docket", { href: "quotation/costing" }), { key: "revision", label: "Revision", kind: "number", format: "int" }, text("item", "Item"), text("erpItem", "ERP item"),
      num("qty", "Qty"), text("unit", "Unit", { search: false }), text("bomId", "BOM ID"), num("rmCost", "RM cost"), num("drumCost", "Drum cost"), num("freight", "Freight"),
      num("exWorks", "Ex-works"), num("priceExGst", "Price ex GST"), num("gst", "GST"), num("priceInclGst", "Price incl GST")],
    defaultOrder: Prisma.sql`"id" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" DESC`,
  }),
  "tq-quotation-review": def({
    name: "tq-quotation-review",
    title: "Quotation export and review",
    source: () => Prisma.sql`(
      SELECT c.id, r.docket_no AS "docket", r.revision AS "revision", r.status::text AS "runStatus", c.author, c.comment, ${ymd("c.created_at")} AS "date"
      FROM costing_review c JOIN costing_run r ON r.id = c.run_id) t`,
    columns: [hidden("id"), text("docket", "Docket"), { key: "revision", label: "Revision", kind: "number", format: "int" }, text("runStatus", "Run status", { search: false }),
      text("author", "Author"), text("comment", "Comment"), dayCol("date", "Date")],
    defaultOrder: Prisma.sql`"id" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" DESC`,
  }),
  "tq-bom-master": def({
    name: "tq-bom-master",
    title: "BOM master",
    source: () => Prisma.sql`(SELECT bom_id AS "bomId", erp_code AS "erpCode", rm_name AS "rawMaterial", consumption::float8 AS "consumption", unit FROM non_chain_bom) t`,
    columns: [text("bomId", "BOM ID"), text("erpCode", "ERP code"), text("rawMaterial", "Raw material"), num("consumption", "Consumption"), text("unit", "Unit", { search: false })],
    defaultOrder: Prisma.sql`"bomId" ASC`,
    defaultSort: { key: "bomId", dir: "asc" },
    tiebreak: Prisma.sql`"rawMaterial" ASC`,
  }),
  "tq-dd-master": snap("tq-dd-master", "DD master", "DRUM_INDENT", "DRUM TYPE/STOCK", ["CODE", "DRUM NAME", "DRUM REQ", "STOCK", "FINAL DRUM REQ"]),
  "tq-drums-per-truck": snap("tq-drums-per-truck", "Drums per truck master", "CLAUDE_COSTINGS", "DRUMS PER TRUCK MASTER", ["TRUCK_TYPE", "DRUM_TYPE", "DRUM_SIZE",
    "MAX_DRUMS_PER_TRUCK", "TYPICAL_DRUMS_PER_TRUCK", "REQS_SEEN", "MAX_SEEN_IN_REQ", "FO_NOS", "DRUMS_IN_REQ", "TRUCKS_PLACED", "WT_PER_DRUM_KG", "LOAD_AT_MAX_T",
    "TRUCK_CAP_T", "RAW_MAX_INCL_OVERLOAD", "CHECK"]),
  "tq-item-master": snap("tq-item-master", "Item master", "ITEM_MASTER", "laser Item master", ["Item Code", "Item Name", "Proposed Item Name", "Item Level 1 Name",
    "Item Level 2 Name", "Item Level 3 Name", "Item Nature Name", "Main UM"]),
  "tq-spec-master": snap("tq-spec-master", "Specification master", "SPEC_MASTER", "Specification Master", ["ITEM SCHEDULE", "PROPOSE ERP ITEM NAME @ CODE", "Utility",
    "STATE", "Country", "Voltage Grade", "Conductor", "Insulation", "Armouring", "Inner Sheath", "Outer Sheath", "PROPOSE DRUM TYPE", "FIRST DOCKET NO", "Source", "Availibility"]),
  // shortcut: the certificate number does not open the PDF yet (laser-tender serves it from the office file server, app/api/type-test/file); add that route when the files move.
  "tq-type-test": snap("tq-type-test", "Type test", "TYPE_TEST_LEDGER", "TTR JIST", TYPE_TEST_COLS),
  "tq-approved-gtp": snap("tq-approved-gtp", "Pre-approved GTP", "PRE_APPROVED_GTP", "Pree approved GTP", ["ITEM CODE", "Item Name", "Utility", "STATE", "Country",
    "Project schem", "APPROVAL STATUS", "STATUS", "Attachment Type", "Contract Number", "GTP ATTACHMENT", "Timestamp"], { newestFirst: true }),
  "tq-mail-documents": snap("tq-mail-documents", "Mail documents", "MAIL_DOCUMENTS", "→ Asmita Mallick", ["Mail date", "Company", "Type", "Status", "File name", "Client",
    "Mail subject", "Docket no.", "PO no.", "App", "Drive link", "Mail link"]),
  // Touhid's link: the newest row for the same docket in the costing upload form (COST_UPLOAD); without one, the text from Claude's sheet.
  "tq-costing-sheets": def({
    name: "tq-costing-sheets",
    title: "Attachment of costing sheet",
    source: () => Prisma.sql`(
      SELECT c.row_no AS "rowNo", c.data->>'ENQ Docket No' AS "docket", c.data->>'Party' AS "party", c.data->>'Utility' AS "utility",
             c.data->>'Quotation No' AS "quotationNo", c.data->>'Items costed' AS "itemsCosted",
             CASE WHEN coalesce(c.data->>'Drive file id', '') <> '' THEN 'https://drive.google.com/file/d/' || (c.data->>'Drive file id') || '/view' END AS "claudeSheet",
             coalesce(u.link, c.data->>'Touhid costing sheet (link)') AS "touhidSheet", c.data->>'Touhid approval' AS "touhidApproval",
             c.data->>'Touhid remarks / review status' AS "reviewStatus"
      FROM sheet_snapshot c
      LEFT JOIN (SELECT DISTINCT ON (upper(btrim(data->>'ENQ Docket No'))) upper(btrim(data->>'ENQ Docket No')) AS docket, btrim(data->>'Upload Costing Sheet') AS link
          FROM sheet_snapshot WHERE sheet_key = 'COST_UPLOAD' AND tab_name = 'Cost' AND btrim(coalesce(data->>'ENQ Docket No', '')) <> ''
            AND btrim(coalesce(data->>'Upload Costing Sheet', '')) <> ''
          ORDER BY 1, row_no DESC) u ON u.docket = upper(btrim(c.data->>'ENQ Docket No'))
      WHERE c.sheet_key = 'CLAUDE_COSTINGS' AND c.tab_name = 'CLAUDE COSTING SHEETS' AND coalesce(c.data->>'ENQ Docket No', '') <> '') t`,
    columns: [hidden("rowNo"), text("docket", "Docket"), text("party", "Party"), text("utility", "Utility"), text("quotationNo", "Quotation no."),
      text("itemsCosted", "Items costed", { search: false }), text("claudeSheet", "Claude costing sheet", { search: false }),
      text("touhidSheet", "Touhid costing sheet", { search: false }), text("touhidApproval", "Touhid approval"), text("reviewStatus", "Review status")],
    defaultOrder: Prisma.sql`"rowNo" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"rowNo" DESC`,
  }),
  // Quantities and dates only, never rates or amounts. Rows without a proper FY are left out (as in laser-tender).
  "tq-supply-history": def({
    name: "tq-supply-history",
    title: "Supply history",
    source: () => Prisma.sql`(
      SELECT id, fy, "saleBillNumber" AS "saleBillNo", to_char(d, 'YYYY-MM-DD') AS "saleBillDate", "partyName" AS "party", utility,
             "docketNo" AS "docket", "itemCode" AS "itemCode", "itemSchedule" AS "itemSchedule", "itemName" AS "itemName", "invoiceQty" AS "invoiceQty",
             "lrNo" AS "lrNo", "truckNo" AS "truckNo", "partyRefNo" AS "partyRefNo", "partyRefDate" AS "partyRefDate", "contractVrNo" AS "contractNo",
             "quotationNo" AS "quotationNo"
      FROM (SELECT *, CASE WHEN "saleBillDate" ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}$' THEN to_date("saleBillDate", 'DD-Mon-YY')
              WHEN "saleBillDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?Z$' THEN ("saleBillDate"::timestamptz AT TIME ZONE 'Asia/Kolkata')::date END AS d
            FROM "SupplyHistory" WHERE fy ~ '^[0-9]{2}-[0-9]{2}$') s) t`,
    columns: [{ key: "id", label: "id", kind: "text", hidden: true }, text("fy", "FY", { search: false }), text("saleBillNo", "Sale bill no."), dayCol("saleBillDate", "Sale bill date"),
      text("party", "Party"), text("utility", "Utility"), text("docket", "Docket"), text("itemCode", "Item code"), text("itemSchedule", "Item schedule"),
      text("itemName", "Item name"), num("invoiceQty", "Invoice qty"), text("lrNo", "LR no."), text("truckNo", "Truck no."), text("partyRefNo", "Party ref no."),
      text("partyRefDate", "Party ref date", { search: false }), text("contractNo", "Contract no."), text("quotationNo", "Quotation no.")],
    defaultOrder: Prisma.sql`"saleBillDate" DESC NULLS LAST`,
    defaultSort: { key: "saleBillDate", dir: "desc" },
    tiebreak: Prisma.sql`"id" ASC`,
  }),
  "tq-performance": def({
    name: "tq-performance",
    title: "Performance history",
    source: () => Prisma.sql`(
      SELECT p.serial, p."certificateName" AS "certificate", CASE WHEN p."certificateUrl" ~ '^https?://' THEN p."certificateUrl" END AS "certificateUrl",
             p."partyName" AS "party", p."utilityOrClient" AS "utilityOrClient", p."utilityNames" AS "utilityNames", p."itemSchedule" AS "itemSchedule",
             p."useNotUse" AS "useNotUse",
             to_char(p."issueDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "issueDate",
             to_char(p."signingDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "signingDate",
             p."partyReferenceNo" AS "partyReferenceNo", o.serial AS "duplicateOf",
             (SELECT nullif(count(DISTINCT s."saleBillNumber"), 0) FROM "_CertSupplyHistory" l JOIN "SupplyHistory" s ON s.id = l."B" WHERE l."A" = p.id)::int AS "saleBills"
      FROM performance_certificates p LEFT JOIN performance_certificates o ON o.id = p."duplicateOfId") t`,
    columns: [{ key: "serial", label: "Serial", kind: "number", format: "int" }, text("certificate", "Certificate"), text("certificateUrl", "Certificate file", { search: false }),
      text("party", "Party"), text("utilityOrClient", "Utility / client"), text("utilityNames", "Utility names"), text("itemSchedule", "Item schedule"),
      text("useNotUse", "Use / not use", { search: false }), dayCol("issueDate", "Issue date"), dayCol("signingDate", "Signing date"),
      text("partyReferenceNo", "Party reference no."), { key: "duplicateOf", label: "Duplicate of", kind: "number", format: "int" },
      { key: "saleBills", label: "Sale bills", kind: "number", format: "int" }],
    defaultOrder: Prisma.sql`"serial" ASC`,
    defaultSort: { key: "serial", dir: "asc" },
    tiebreak: Prisma.sql`"serial" ASC`,
  }),
  // ── Contract side (laser-tender Sales contract, PV, Reports → ERP lists) ──
  "tq-sales-contract": def({
    name: "tq-sales-contract",
    title: "Sales contract",
    source: () => Prisma.sql`(
      SELECT id, "contractNumber", "quotationNumber", ${textDay("contractDate")} AS "contractDate", "customerName", "partyOrderNo",
             ${textDay("partyOrderDate")} AS "partyOrderDate", "itemCode", "itemName", "priceBasis", ${textDay("deliveryDate")} AS "deliveryDate", "contractQty",
             "netContractQty", rate, "mfgClrnQty", "balanceContractQty", "pendingOfferAgainstMC", "pendingDIAgainstInspection", "pendingDIAgainstContract",
             "balanceDispatchQty", "cancelledQty", "invoiceQty",
             -- laser-tender app/sales-contract/page.tsx:83-93 shouldShortClose: balance < 0.5 and < 2% of the contract qty
             CASE WHEN ${textNum("balanceDispatchQty")} < 0.5 AND ${textNum("balanceDispatchQty")} < 0.02 * ${textNum("contractQty")} THEN 'TO BE SHORT CLOSED'
               ELSE "percentBalContractQty" END AS "percentBalContractQty",
             "closedFlag", "itemScheduleName", "ourStaffName", "accountClass",
             round((${textNum("basicValue")} / 1e7)::numeric, 4)::float8 AS "basicValue", "createdAt"
      FROM "SalesContract") t`,
    columns: [
      { key: "id", label: "id", kind: "text", hidden: true }, { key: "createdAt", label: "Added", kind: "time", hidden: true },
      text("contractNumber", "Contract No"), text("quotationNumber", "Quotation Number"), dayCol("contractDate", "Contract Date"),
      text("customerName", "Customer Name"), text("partyOrderNo", "Party Order No"), dayCol("partyOrderDate", "Party Order Date"),
      text("itemCode", "Item Code"), text("itemName", "Item Name"), text("priceBasis", "Price Basis", { search: false }), dayCol("deliveryDate", "Delivery Date"),
      text("contractQty", "Contract Qty", { search: false }), text("netContractQty", "Net Contract Qty", { search: false }), text("rate", "Rate", { search: false }),
      text("mfgClrnQty", "Mfg Clrn Qty", { search: false }), text("balanceContractQty", "Balance Contract Qty", { search: false }),
      text("pendingOfferAgainstMC", "Pending Offer MC", { search: false }), text("pendingDIAgainstInspection", "Pending DI Insp", { search: false }),
      text("pendingDIAgainstContract", "Pending DI Cont", { search: false }), text("balanceDispatchQty", "Balance Dispatch Qty", { search: false }),
      text("cancelledQty", "Cancelled Qty", { search: false }), text("invoiceQty", "Invoice Qty", { search: false }), text("percentBalContractQty", "% Bal Contract Qty", { search: false }),
      text("closedFlag", "Closed Flag", { search: false }), text("itemScheduleName", "Item Schedule Name"), text("ourStaffName", "Our Staff Name"),
      text("accountClass", "Account Class", { search: false }), num("basicValue", "Basic Value (Cr.)"),
    ],
    defaultOrder: Prisma.sql`"createdAt" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
    // laser-tender app/sales-contract/page.tsx:366-371: over the rows that match
    stats: [
      { label: "Total Records", sql: Prisma.sql`count(*)` },
      { label: "With Rate", sql: Prisma.sql`count(*) FILTER (WHERE rate IS NOT NULL AND rate <> '')` },
      { label: "With Balance Qty", sql: Prisma.sql`count(*) FILTER (WHERE "balanceContractQty" IS NOT NULL AND "balanceContractQty" <> '')` },
    ],
  }),
  // PV PROV open contracts: our PV per unit next to the sheet's own PV VALUE (laser-tender lib/pvSheet.ts, Circulars tabs).
  "tq-pv": rowsDef({
    name: "tq-pv",
    title: "PV per unit: sheet vs computed",
    columns: [
      text("contract", "Contract"), text("item", "Item"), text("lot", "Lot"), dayCol("baseDate", "Base date"), dayCol("applicableDate", "Applicable date"),
      text("sheetPv", "Sheet PV", { search: false }), num("pv", "Computed PV"), num("diff", "Difference"), num("pctPv", "% PV"),
      text("status", "Status", { search: false, tones: { MATCH: "good", DIFFER: "critical", COMPUTED: "accent", "NOT COMPUTED": "neutral" } }),
      text("recommendation", "Recommendation"), text("warnings", "Warnings"),
    ],
    defaultSort: null,
    rows: async () => {
      const [{ mapPvRows }, { todayIst }, db] = await Promise.all([import("../tender/pv-sheet.ts"), import("../tender/logistics-data.ts"), kgpDb()]);
      const tabs = ["PV PROV open contracts", "PV ITEM FACTORS", "PV INDEX MONTHLY"];
      const raw = await db.$queryRaw<{ tab_name: string; data: Record<string, string> }[]>`
        SELECT tab_name, data FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = ANY(${tabs}) ORDER BY row_no`;
      const [contracts, factors, index] = tabs.map((t) => raw.filter((r) => r.tab_name === t).map((r) => r.data));
      if (!contracts.length || !factors.length || !index.length) return [];
      return mapPvRows(contracts, factors, index, todayIst()).map((r) => ({
        contract: r.contract, item: `${r.itemCode} · ${r.itemName}`, lot: r.lot || null, baseDate: r.baseDate, applicableDate: r.applicableDate,
        sheetPv: r.sheetPv == null ? r.sheetPvText || null : r.sheetPv.toLocaleString("en-IN"), pv: r.pvCapped, diff: r.diff,
        pctPv: r.pctPv == null ? null : Math.round(r.pctPv * 10000) / 100, status: r.status,
        recommendation: [r.advice, r.sheetAdvice && `sheet: ${r.sheetAdvice}`].filter(Boolean).join(" | ") || null,
        warnings: [r.note, ...r.warnings, r.ceilingApplied ? `ceiling applied (uncapped ${r.pv?.toLocaleString("en-IN")})` : ""].filter(Boolean).join(" | ") || null,
      }));
    },
  }),
  "tq-erp-tenders": dump("tq-erp-tenders", "ERP tenders", "TENDER DUMP", "VRDATE",
    ["VRNO", "VRDATE", "UTILITY NAME", "CUSTOMER NAME", "TENDER DESC", "TENDER REFNO", "TENDER TYPE NAME", "DUE DATE", "BID SUBMITTED DATE", "MIN QTN AMT (LAKHS)", "MAX QTN AMT (LAKHS)"]),
  "tq-erp-quotations": dump("tq-erp-quotations", "ERP quotation lines", "QTN DUMP", "QUOTATION_DATE",
    ["QUOTATION_NO", "QUOTATION_DATE", "SLNO", "TENDER_VRNO", "ENQUIRY_NO", "CLIENT", "ITEM_CODE", "ITEM_NAME", "UM", "QUOTATION_QTY", "RATE", "QUOTATION_VALUE", "CONTRACT_NO", "CONTRACT_QTY"]),
  "tq-erp-contracts": dump("tq-erp-contracts", "ERP contract lines", "CONT DUMP", "CONTRACT_DATE",
    ["CONTRACT_NO", "CONTRACT_DATE", "CUSTOMER_CODE", "PARTY_ORDER_NO", "ITEM_CODE", "ITEM_NAME", "UM", "RATE", "CONTRACT_QTY", "INVOICE_QTY", "BALANCE", "CONT_VALUE", "QUOTATION_NO", "FREIGHT_BASIS", "TENDER_VRNO"]),

  // ── Logistics (laser-tender /logistics, Puja's guides 00, 01, 13): computed from the ERP copy and the truck sheet ──
  "tq-log-ready": logistics("tq-log-ready", "DIs not yet invoiced", "ready", [
    text("gap", "Gap", { tones: { "NO REQUISITION": "critical", "NO FO YET": "warning", "CHECK TERMS": "warning" } }), text("diNo", "DI no"), dayCol("diDate", "DI date"),
    { key: "daysSinceDi", label: "Days since DI", kind: "number", format: "int" }, text("party", "Party"), text("item", "Item"), text("contract", "Contract"),
    text("freightBasis", "Freight basis", { search: false }), text("who", "Who books truck", { search: false, tones: BOOK_TONES }), text("source", "Decided from", { search: false }),
    text("reqNo", "Requisition"), text("requisitionBy", "Requisition by"), text("fo", "FO"), dayCol("truckNeeded", "Truck needed"), dayCol("bookBy", "Book by"),
    num("diQty", "DI qty"), num("balance", "Balance to invoice"), text("um", "UM", { search: false }),
  ]),
  "tq-log-planning": logistics("tq-log-planning", "Requisitions to plan: pending, no FO, needed by tomorrow", "planning", [
    text("company", "Company"), text("reqNo", "REQ NO"), text("reqDateText", "Requirement date", { search: false }), text("urgency", "Urgency", { search: false }),
    text("loading", "Loading"), text("unloading", "Unloading"), text("trucks", "Trucks", { search: false }), text("truckType", "Truck type", { search: false }),
    text("weightMt", "Approx weight (MT)", { search: false }), text("items", "Items"), text("drums", "Drums", { search: false }), text("diNos", "ERP DI no"),
    text("party", "Party"), text("requisitionBy", "Requisition by"),
  ]),
  "tq-log-preplan": logistics("tq-log-preplan", "Inspected, DI not yet made (tentative)", "preplan", [
    text("party", "Party"), text("item", "Item"), text("mc", "MC"), text("contract", "Contract"), dayCol("inspectionDate", "Inspection date"), num("balDiQty", "Balance DI qty"),
    text("um", "UM", { search: false }), text("lastDi", "Last DI"), text("diStatus", "DI status", { search: false }), text("freightBasis", "Freight basis", { search: false }),
    text("who", "Who books truck", { search: false, tones: BOOK_TONES }), text("source", "Decided from", { search: false }),
  ]),
  "tq-log-deadlines": logistics("tq-log-deadlines", "Open FOR contracts due from today: book the truck by", "deadlines", [
    text("contract", "Contract"), text("party", "Party"), text("item", "Item"), num("balance", "Balance qty"), text("um", "UM", { search: false }), dayCol("due", "Next due date"),
    dayCol("truckNeeded", "Truck needed"), dayCol("bookBy", "Book truck by"), { key: "daysLeft", label: "Days left", kind: "number", format: "int" },
    text("flag", "Flag", { search: false, tones: { OVERDUE: "critical", "BOOK NOW": "warning" } }),
  ]),
  "tq-log-overdue": logistics("tq-log-overdue", "Schedule overdue – verify (not treated as backlog until the Laser team checks them)", "overdue", [
    text("party", "Customer"), text("contract", "Contract"), text("item", "Item"), num("balance", "Balance qty"), text("um", "UM", { search: false }), dayCol("due", "Scheduled date"),
    { key: "daysPast", label: "Days past schedule", kind: "number", format: "int" }, text("bucket", "Age", { search: false }), text("lastInvoice", "Last invoice", { search: false }),
    text("lastDi", "Last DI", { search: false }),
  ]),
  "tq-log-gaps": logistics("tq-log-gaps", "Gap list as saved each day, last 7 days", "gaps", [
    dayCol("day", "Day"), text("gap", "Gap"), text("diNo", "DI no"), dayCol("diDate", "DI date"), text("party", "Party"), text("contract", "Contract"),
    text("who", "Who books truck", { search: false }), text("reqNo", "Requisition"), text("requisitionBy", "Requisition by"), text("fo", "FO"), dayCol("bookBy", "Book by"),
  ]),

  // ── Asset (laser-tender Asset → Car maintenance): Full Car List from table car, the other tabs from the sheet copy ──
  "tq-cars": def({
    name: "tq-cars",
    title: "Full Car List",
    roles: ASSET_ROLES,
    source: () => Prisma.sql`(
      SELECT row_no AS "rowNo", car_number AS "carNumber", make_model AS "makeModel", used_by AS "usedBy", location, state_location AS "state",
             vehicle_status AS "vehicleStatus", insurance_expiry AS "insuranceExpiry", road_tax_upto AS "roadTaxUpto", puc, all_docs_available AS "allDocs",
             remarks, owner, insurer, policy_no AS "policyNo", reg_date AS "regDate", mfg_date AS "mfgDate", purchase_date AS "purchaseDate", vendor,
             engine_no AS "engineNo", chassis_no AS "chassisNo"
      FROM car) t`,
    columns: [
      hidden("rowNo"), text("carNumber", "Car number"), text("makeModel", "Make & model"), text("usedBy", "Used by"), text("location", "Location"), text("state", "State"),
      text("vehicleStatus", "Vehicle status", { search: false }), text("insuranceExpiry", "Insurance expiry (own damage)", { search: false }),
      text("roadTaxUpto", "Road tax paid upto", { search: false }), text("puc", "PUC", { search: false }), text("allDocs", "All docs available", { search: false }),
      text("remarks", "Remarks"), text("owner", "Owner"), text("insurer", "Insurer"), text("policyNo", "Policy no"), text("regDate", "Reg. date", { search: false }),
      text("mfgDate", "Mfg date", { search: false }), text("purchaseDate", "Date of purchase", { search: false }), text("vendor", "Vendor"), text("engineNo", "Engine no"),
      text("chassisNo", "Chassis no"),
    ],
    defaultOrder: Prisma.sql`"rowNo" ASC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"rowNo" ASC`,
  }),
  ...(Object.fromEntries(CAR_TABS.map((t) => [t.name, carTab(t)])) as Record<(typeof CAR_TABS)[number]["name"], RowsTableDef>),

  // laser-tender app/reports/page.tsx ?tab=status (:17-35): every desk page with its summary; the admin edits it (/admin/page-status).
  "tq-page-status": rowsDef({
    name: "tq-page-status",
    title: "Page status",
    roles: rolesWith("edit.users"),
    columns: [text("page", "Page"), text("desk", "Desk", { search: false }), text("group", "Group"), text("path", "Path"), text("summary", "Summary"),
      text("editedBy", "Edited by", { search: false }), dayCol("editedAt", "Edited on"), text("draft", "Draft summary", { search: false })],
    defaultSort: null,
    rows: async () => {
      const { TENDER_PAGES } = await import("../tender/pages.ts");
      const { summaryKey } = await import("../tender/page-summary.ts");
      const saved = new Map((await (await kgpDb()).pageSummary.findMany()).map((r) => [r.href, r]));
      return TENDER_PAGES.map((p) => {
        const path = summaryKey(p);
        const s = saved.get(path);
        return { page: p.label, desk: p.stage, group: p.group, path, summary: s?.text ?? p.summary, editedBy: s?.edited_by ?? null,
          editedAt: s ? new Date(s.edited_at.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : null, draft: p.summary };
      });
    },
  }),
} satisfies Record<string, SqlTableDef | RowsTableDef>;
