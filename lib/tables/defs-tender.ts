import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";
import type { PageSize } from "./shared.ts";

// Tables of the enquiry → quotation pages merged from laser-tender (LASERPOWER ENQUIRY), 11-Dec-26. Registered in TABLES
// (defs.ts) by one spread. Same columns as laser-tender's pages (app/page.tsx, lib/reports.ts, app/enquiries/mails,
// app/quotations/price-move); its own table components are not used (docs/order-chain-merge-base.md).
// Company level and commercial: signed-in readers only (roles: []). The tables are the migration
// 20261211120000_laser_tender_enquiry copies, filled by scripts/tender-copy.ts.

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", search: true, ...o });
const num = (key: string, label: string): ColumnDef => ({ key, label, kind: "number", format: "plain" });
const dayCol = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });
const hidden = (key: string): ColumnDef => ({ key, label: key, kind: "number", hidden: true });
/** A day column's value: the date as YYYY-MM-DD text. */
const ymd = (col: string) => Prisma.raw(`to_char(${col}, 'YYYY-MM-DD')`);

const def = (d: Omit<SqlTableDef, "roles" | "defaultSize"> & { defaultSize?: PageSize }): SqlTableDef => ({ defaultSize: 25, roles: [], ...d });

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
function snap(name: string, title: string, sheet: string, tab: string, headers: string[], o: { newestFirst?: boolean; labels?: (h: string) => string } = {}): SqlTableDef {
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
  });
}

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
             t."LostStillScope" AS "lostStillScope", ${ymd("e.quotation_date")} AS "quotationDate", nullif(btrim(e.account_holder), '') AS "accountHolder",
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
      text("lostStillScope", "Lost / Still Scope", { search: false }),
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
             first_from AS "from", subject, msg_count AS "messages", attach_names AS "files", docket_no AS "enquiry", reason AS "why"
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
    columns: [hidden("id"), text("docket", "Docket"), { key: "revision", label: "Revision", kind: "number", format: "int" }, text("item", "Item"), text("erpItem", "ERP item"),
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
  // app/quotations/price-move: the stored quotation; "Move now", "Left for negotiation" and "Trigger now" need the live Al
  // price (laser-tender lib/priceMove.ts), not merged yet.
  "tq-price-move": def({
    name: "tq-price-move",
    title: "Price-move trigger",
    source: () => Prisma.sql`(
      SELECT id, quotation_no AS "quotationNo", party_name AS "party", item, quantity::float8 AS "qty", price_basis AS "basis", account_name AS "accountHolder",
             ${ymd("first_quote_date")} AS "firstQuotation", rev, quoted_rate::float8 AS "quotedRate", ${ymd("validity_date")} AS "validTill",
             base_al::float8 AS "baseAl", discount_offered::float8 AS "discountOffered", CASE WHEN closed_at IS NULL THEN 'Watched' ELSE 'Closed' END AS "state"
      FROM price_quote) t`,
    columns: [{ key: "id", label: "No", kind: "number", format: "int" }, text("quotationNo", "Quotation no."), text("party", "Party"), text("item", "Item"), num("qty", "Qty"),
      text("basis", "Basis", { search: false }), text("accountHolder", "Account holder"), dayCol("firstQuotation", "First quotation"),
      { key: "rev", label: "Rev", kind: "number", format: "int" }, num("quotedRate", "Quoted rate"), dayCol("validTill", "Valid till"), num("baseAl", "Base Al price"),
      num("discountOffered", "Discount offered"), text("state", "State", { search: false, tones: { Watched: "warning", Closed: "neutral" } })],
    defaultOrder: Prisma.sql`"id" DESC`,
    defaultSort: { key: "id", dir: "desc" },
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
} satisfies Record<string, SqlTableDef>;
