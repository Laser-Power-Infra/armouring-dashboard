"use server";

// Price-move page actions, ported from laser-tender actions/priceMove.ts (eeec942): same validation and writes.
// Laser's ADMIN = our admin role (lib/access/roles.ts); adding a quotation is open to any signed-in user, as in laser.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { changed } from "@/lib/cached";
import { plantToday } from "@/lib/club/load";
import { db } from "@/lib/db";
import { RULE_KEYS, SETTING_COLUMN, SETTING_SHEET, SETTING_TAB, alPriceOn, approveDraft, bomAluminium, markupFactor, priceListAluminium, rejectDraft, sheetId } from "@/lib/tender/price-move";
import { PATH } from "./shared";

const back = (msg: string, ok = false): never => redirect(`${PATH}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
const email = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().toLowerCase(); return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s) ? s : null; };
const pos = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
const date = (v: FormDataEntryValue | null) => { const s = String(v ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
/** A markup percentage as typed ("20" = 20%) -> fraction; blank = 0. laser actions/priceMove.ts:224 */
const pctOf = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); if (!s) return 0; const n = Number(s); return Number.isFinite(n) && n >= 0 && n < 100 ? n / 100 : null; };
const user = async () => (await auth())?.user ?? back("Sign in first");
const setSetting = (k: string, v: string) => db.$executeRawUnsafe("INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", k, v);

/** Record a quotation (section 1). Rates and quantities are per km, as the costing. laser actions/priceMove.ts:227 */
export async function addQuoteAction(f: FormData) {
  const u = await user();
  const text = (k: string) => String(f.get(k) ?? "").trim();
  const v = {
    quotation_no: text("quotation_no"), erp_code: text("erp_code"), party_name: text("party_name"), party_email: email(f.get("party_email")), item: text("item"),
    quantity: pos(f.get("quantity")), quoted_rate: pos(f.get("quoted_rate")), quote_date: date(f.get("quote_date")), validity_date: date(f.get("validity_date")),
    basis: text("price_basis"), account_name: text("account_name"), account_email: email(f.get("account_email")),
    extra: pctOf(f.get("extra")), mfg: pctOf(f.get("mfg")), prof: pctOf(f.get("prof")), intt: pctOf(f.get("intt")), insp: pctOf(f.get("insp")), ttr: pctOf(f.get("ttr")),
  };
  const bad = Object.entries(v).filter(([, x]) => x === null || x === "").map(([k]) => k.replace(/_/g, " "));
  if (bad.length) back(`Missing or invalid: ${bad.join(", ")}`);
  if (!["FIRM", "VARIABLE"].includes(v.basis)) back("Price basis must be Firm or Variable");
  // A Variable (PV) offer needs its PV base date in the docket (enquiry items); without one it is a Firm offer and the trigger applies.
  const docket = text("docket_no");
  const asked = v.basis;
  if (v.basis === "VARIABLE" && !(docket && (await db.$queryRawUnsafe<unknown[]>("SELECT 1 FROM enquiry_item WHERE docket_no = $1 AND base_date IS NOT NULL AND deleted_at IS NULL LIMIT 1", docket)).length))
    v.basis = "FIRM";
  if (v.validity_date! < v.quote_date!) back("Validity date is before the quotation date");

  // aluminium kg/km: the Circulars price list (as the costing), else the BOM given
  const bomId = text("bom_id");
  const al = (await priceListAluminium(db, v.erp_code)) ?? (bomId ? await bomAluminium(db, bomId) : null);
  if (!al) back(`Item ${v.erp_code} has no aluminium weight in the Circulars price list${bomId ? ` and BOM ${bomId} has no "Aluminium Wire Rod" line` : " - add it there, or give the BOM id used"}`);
  const base = await alPriceOn(db, v.quote_date!);
  if (!base) back(`No aluminium price on or before ${v.quote_date} in the synced rate sheet`);
  const factor = markupFactor({ extra: v.extra!, mfg: v.mfg!, prof: v.prof!, intt: v.intt!, insp: v.insp!, ttr: v.ttr! });
  const rows = await db.$queryRawUnsafe<{ id: number }[]>(`INSERT INTO price_quote (quotation_no, docket_no, erp_code, bom_id, party_name, party_email, item, quantity, unit,
      al_qty_per_unit, markup_factor, margin, price_basis, account_name, account_email, first_quote_date, quote_date, validity_date, quoted_rate, quote_al, base_al, created_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'km', $9, $10, $11, $12, $13, $14, $15::date, $15::date, $16::date, $17, $18, $18, $19) RETURNING id`,
    v.quotation_no, docket || null, al!.erpCode ?? v.erp_code, bomId, v.party_name, v.party_email, v.item, v.quantity, al!.kg, factor, v.mfg! * 100,
    v.basis, v.account_name, v.account_email, v.quote_date, v.validity_date, v.quoted_rate, base!.price, u.email ?? null);
  changed();
  redirect(`${PATH}?id=${rows[0].id}${asked !== v.basis ? `&ok=${encodeURIComponent("Entered as FIRM: the docket has no PV base date, so the price-move trigger applies")}` : ""}`);
}

/** Where the aluminium price is read (section 2). Admins only. laser actions/priceMove.ts:270 */
export async function saveSettingsAction(f: FormData) {
  if ((await user()).role !== "admin") back("Only an admin can change the price sheet");
  const url = String(f.get("sheet_url") ?? "").trim(), tab = String(f.get("tab") ?? "").trim(), column = String(f.get("column") ?? "").trim();
  if (!sheetId(url)) back("That is not a Google Sheet link");
  if (!tab || !column) back("Tab and column are required");
  for (const [k, val] of [[SETTING_SHEET, url], [SETTING_TAB, tab], [SETTING_COLUMN, column]]) await setSetting(k, val);
  changed();
  back("Price sheet saved", true);
}

/** Trigger %, discount share %, life cycle months, auto-send and always-CC. Admins only. laser actions/priceMove.ts:283 */
export async function saveRulesAction(f: FormData) {
  if ((await user()).role !== "admin") back("Only an admin can change the rules");
  const n = (k: string, max: number) => { const x = Number(String(f.get(k) ?? "").trim()); return Number.isFinite(x) && x > 0 && x <= max ? String(x) : null; };
  const trigger = n("trigger", 100), share = n("discount_share", 100), months = n("life_months", 24);
  if (!trigger || !share || !months || !Number.isInteger(Number(months))) back("Trigger and discount share are percentages (above 0, up to 100); life cycle is whole months");
  const cc = String(f.get("cc") ?? "").split(/[,;\s]+/).filter(Boolean);
  if (cc.some((c) => !email(c))) back("Always-CC must be email addresses, separated by commas");
  const values: [string, string][] = [[RULE_KEYS.trigger, trigger!], [RULE_KEYS.discountShare, share!], [RULE_KEYS.lifeMonths, months!],
    [RULE_KEYS.autoSend, f.get("auto_send") === "on" ? "on" : "off"], [RULE_KEYS.cc, cc.map((c) => c.toLowerCase()).join(", ")]];
  for (const [k, val] of values) await setSetting(k, val);
  changed();
  back("Rules saved", true);
}

/** Approve (send) or reject a drafted party mail. Admins only (Puja). laser actions/priceMove.ts:300 */
export async function decideDraftAction(f: FormData) {
  const u = await user();
  if (u.role !== "admin") back("Only an admin can approve or reject a draft");
  const id = Number(f.get("event_id")), approve = f.get("decision") === "approve";
  let msg = "";
  try {
    if (approve) { const mailError = await approveDraft(db, id, u.email ?? "admin", plantToday()); msg = mailError ? `Sent the withdrawal, but not the revised quotation: ${mailError}` : "Approved and sent"; }
    else { await rejectDraft(db, id, u.email ?? "admin"); msg = "Rejected: no mail sent"; }
  } catch (err) {
    msg = `ERR ${err instanceof Error ? err.message : String(err)}`;
  }
  changed();
  if (msg.startsWith("ERR ")) back(msg.slice(4));
  back(msg, !msg.startsWith("Sent the withdrawal"));
}
