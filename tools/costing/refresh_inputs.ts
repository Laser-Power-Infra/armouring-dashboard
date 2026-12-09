// Builds the cost engine's local inputs snapshot (tools/costing/inputs/snapshot.json, NOT committed) from the sources
// the company's costing already uses. READ-ONLY everywhere: spreadsheets.readonly scope, GETs on the SFG Data API.
//
//   npx tsx --env-file=.env.local tools/costing/refresh_inputs.ts [outFile]
//
// Sources (see docs/costing-logic.md §2 for what each one feeds):
//   Circulars 1qATwj8r…              DAILY RM RATES, DAILY MKT CP, PV INDEX MONTHLY, PV DATE RULE MAP
//   CLAUDE COSTINGS 108aUfQh…        DRUM MASTER, DRUMS PER TRUCK MASTER, FREIGHT RATES, FREIGHT ABNORMAL, TOUHID ITEMS,
//                                    CLAUDE COSTING SHEETS, SUMMARY, ITEM COSTING, RM DETAIL (dockets already costed)
//   MASTER BOM ACTUAL 1pdw9cLl…      NON CHAIN BOM, MRP/IS
//   TENDER DUMP (Copy - auto sync)   QTN DUMP (ERP quotation lines: RATE = ex-works per km) from ERP_QUOTES_FROM
//   SFG Data API (SFG_DATA_API_URL)  oracle_bom_rm_master (ERP BOM lines, cross-check), load_bom_data (drum/length per item at MC)
// Dockets and items come through readDockets()/readItems() only, so the source can move from the sheets to the office-app
// database (replacing Smartsheet, Puja 10-Dec-26) without touching the engine.
import { google } from "googleapis";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const SHEETS = {
  circulars: { id: "1qATwj8rCRpyzpto_-ErKEbjKrEVEfAp0DLGJE7K47Go", name: "Circulars" },
  costings: { id: "108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus", name: "CLAUDE COSTINGS" },
  bom: { id: "1pdw9cLlIS2JsS-5zQxnW2sEtM5THrIF6hPra6mmOGb8", name: "MASTER BOM ACTUAL" },
  erp: { id: "1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w", name: "TENDER DUMP (Copy - auto sync)" },
} as const;
const ERP_QUOTES_FROM = "2025-04-01"; // QTN DUMP lines kept in the snapshot (party's last quote, comparatives)

type Cell = string | number | boolean | null | undefined;
type Grid = Cell[][];

function auth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_KEY not set");
  return new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
}
const sheets = google.sheets({ version: "v4", auth: auth() });

async function read(sheet: keyof typeof SHEETS, ranges: string[]): Promise<Grid[]> {
  const r = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: SHEETS[sheet].id, ranges, valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return (r.data.valueRanges ?? []).map((v) => (v.values ?? []) as Grid);
}

const t = (v: Cell) => (v === null || v === undefined ? "" : String(v).replace(/\r/g, "").trim());
const n = (v: Cell): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = t(v).replace(/,/g, "");
  return s !== "" && Number.isFinite(Number(s)) ? Number(s) : null;
};
/** Sheets serial day → yyyy-mm-dd. */
const day = (v: Cell): string | null => {
  const x = n(v);
  if (x === null || x < 20000 || x > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(x) * 86_400_000).toISOString().slice(0, 10);
};
const header = (g: Grid, row = 0) => (g[row] ?? []).map(t);
const objects = (g: Grid, headRow = 0) => {
  const h = header(g, headRow);
  return g.slice(headRow + 1).filter((r) => r.some((c) => t(c) !== "")).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? null])));
};

/** A dated rate table: names in `nameRow`, dates in column A from `firstRow`; rows sorted by date, blanks kept as null. */
function rateTable(g: Grid, nameRow: number, firstRow: number) {
  const names = header(g, nameRow);
  const rows = g.slice(firstRow).flatMap((r) => {
    const d = day(r[0]);
    return d ? [[d, names.map((_, i) => (i === 0 ? null : n(r[i])))] as [string, (number | null)[]]] : [];
  });
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return { names, rows, first: rows[0]?.[0] ?? null, last: rows.at(-1)?.[0] ?? null };
}

/** SFG Data API table, all pages (GET /<table>?limit=&offset=). */
async function sfg(table: string): Promise<Record<string, Cell>[]> {
  const base = process.env.SFG_DATA_API_URL;
  if (!base) return [];
  const out: Record<string, Cell>[] = [];
  for (let offset = 0; ; offset += 100_000) {
    const r = await fetch(new URL(`${table}?limit=100000&offset=${offset}`, base.endsWith("/") ? base : `${base}/`), { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`SFG API ${table}: HTTP ${r.status}`);
    const page = (await r.json()) as Record<string, Cell>[];
    out.push(...page);
    if (page.length < 100_000) return out;
  }
}

/**
 * Dockets to cost. Current source: the CLAUDE COSTINGS sheet (SUMMARY + CLAUDE COSTING SHEETS + PENDING COSTINGS).
 * Future source: the office-app database on the office server (replaces Smartsheet). Change only this function.
 */
async function readDockets() {
  const [summary, sheetsTab] = await read("costings", ["'SUMMARY'!A1:M", "'CLAUDE COSTING SHEETS'!A1:L"]);
  const byDocket = new Map<string, Record<string, unknown>>();
  for (const r of objects(summary)) {
    const docket = t(r["ENQ Docket"]);
    if (!docket) continue;
    byDocket.set(docket.slice(0, 9), { docket: docket.slice(0, 9), party: t(r["Party"]), dom_exp: t(r["Dom/Exp"]), utility: t(r["Utility"]), quotation_no: t(r["Quotation No"]) || null, quote_date_text: t(r["Quote Date"]) || null, spec_basis: t(r["Spec Basis"] ?? r["Spec basis"]) || null });
  }
  for (const r of objects(sheetsTab)) {
    const docket = t(r["ENQ Docket No"]).slice(0, 9);
    if (!docket) continue;
    const d = byDocket.get(docket) ?? { docket };
    byDocket.set(docket, { ...d, party: d.party || t(r["Party"]), utility: d.utility || t(r["Utility"]), quotation_no: d.quotation_no || t(r["Quotation No"]) || null, touhid_status: t(r["Touhid remarks / review status"]) || null });
  }
  return { source: "CLAUDE COSTINGS: SUMMARY + CLAUDE COSTING SHEETS (future: office-app database)", rows: [...byDocket.values()] };
}

/** Items per docket. Current source: CLAUDE COSTINGS ITEM COSTING + RM DETAIL (consumption with source and formula). */
async function readItems() {
  const [items, rm] = await read("costings", ["'ITEM COSTING'!A1:AQ", "'RM DETAIL'!A1:L"]);
  const lines = new Map<string, Record<string, unknown>[]>();
  for (const r of objects(rm)) {
    const id = t(r["Item ID"]);
    if (!id) continue;
    lines.set(id, [...(lines.get(id) ?? []), { rm: t(r["RM"]), head: t(r["Head (as in Touhid sheet)"]), kg_per_km: n(r["Consumption kg/km (Claude)"]), formula: t(r["Formula / calculation"]), source: t(r["Source (spec / same utility / IS / practical)"]), rate_as_costed: n(r["Rate Rs/kg"]) }]);
  }
  const rows = objects(items).filter((r) => t(r["Item ID"])).map((r) => ({
    item_id: t(r["Item ID"]), docket: t(r["ENQ Docket"]).slice(0, 9), party_item: t(r["Party item name"]), item_name: t(r["ERP item"]),
    item_code: t(r["ERP code"]), qty: n(r["Qty (km)"]), unit: "KM", category: t(r["Category"]), design_basis: t(r["Design basis (Claude)"]),
    consumption: lines.get(t(r["Item ID"])) ?? [],
    // As costed in the sheet (Claude's earlier costing, reviewed by Touhid) – for comparison only, never used as an input.
    as_costed: {
      rm_cost: n(r["RM cost/km (Claude)"]), drum_per_km: n(r["Drum/km (Claude - input)"]), extra_cons_pct: n(r["Extra cons %"]), mfg_pct: n(r["MFG % (Claude)"]),
      prof_pct: n(r["PROF % (Claude)"]), intt_pct: n(r["Intt % (Claude)"]), insp_pct: n(r["Insp % (Claude)"]), ttr_pct: n(r["TTR % (Claude)"]),
      exw: n(r["EXW/km (Claude)"]), freight: n(r["Freight/km (Claude - input)"]), gst_pct: n(r["GST %"]), price: n(r["Price incl GST & freight/km (Claude)"]),
      touhid_exw: n(r["EXW/km (Touhid)"]), touhid_price: n(r["Price incl GST & freight/km (Touhid)"]),
    },
  }));
  return { source: "CLAUDE COSTINGS: ITEM COSTING + RM DETAIL (future: office-app database)", rows };
}

async function main() {
  const out = resolve(process.argv[2] ?? "tools/costing/inputs/snapshot.json");
  const readAt = new Date().toISOString();
  const sources: Record<string, unknown> = {};
  const src = (key: string, sheet: keyof typeof SHEETS | null, tab: string, rows: number, extra: Record<string, unknown> = {}) =>
    (sources[key] = { sheet: sheet ? SHEETS[sheet].name : "SFG Data API", sheet_id: sheet ? SHEETS[sheet].id : null, tab, rows, read_at: readAt, ...extra });

  const [rmRates, mktCp, pvIndex, pvRules] = await read("circulars", ["'DAILY RM RATES'!A1:CZ", "'DAILY MKT CP'!A1:NZ", "'PV INDEX MONTHLY'!A1:AZ", "'PV DATE RULE MAP'!A1:F40"]);
  const daily = rateTable(rmRates, 0, 1);
  src("daily_rm_rates", "circulars", "DAILY RM RATES", daily.rows.length, { first_date: daily.first, last_date: daily.last });
  const mkt = rateTable(mktCp, 1, 4);
  // DAILY MKT CP is pre-filled ahead of today (carry-forward); keep rows up to today only.
  const today = readAt.slice(0, 10);
  mkt.rows = mkt.rows.filter(([d]) => d <= today);
  src("daily_mkt_cp", "circulars", "DAILY MKT CP", mkt.rows.length, { first_date: mkt.rows[0]?.[0] ?? null, last_date: mkt.rows.at(-1)?.[0] ?? null, note: "rows after the read date dropped" });

  const ph = header(pvIndex);
  const typeAt = ph.findIndex((h) => /^TYPE/i.test(h));
  const pv_index = pvIndex.slice(1).flatMap((r) => {
    const d = day(r[0]);
    if (!d) return [];
    const values: Record<string, number> = {};
    ph.forEach((h, i) => { const v = i > 0 && i !== typeAt ? n(r[i]) : null; if (h && v !== null) values[h] = v; });
    return [{ month: `${d.slice(0, 7)}-01`, provisional: /PROVISIONAL/i.test(t(r[typeAt])), values }];
  });
  src("pv_index", "circulars", "PV INDEX MONTHLY", pv_index.length, { last_month: pv_index.at(-1)?.month ?? null });
  const pv_date_rules = pvRules.flatMap((r) => {
    const code = t(r[0]).toUpperCase(), days = n(r[5]), event = t(r[3]).toLowerCase();
    return /^PV[0-9A-Z]$/.test(code) && days !== null && event ? [{ code, event, days, text: t(r[2]) }] : [];
  });
  src("pv_date_rules", "circulars", "PV DATE RULE MAP", pv_date_rules.length);

  const [drum, dpt, fr, fa, ti] = await read("costings", ["'DRUM MASTER'!A1:R", "'DRUMS PER TRUCK MASTER'!A1:O", "'FREIGHT RATES'!A1:O", "'FREIGHT ABNORMAL'!A1:N", "'TOUHID ITEMS'!A1:S"]);
  const drum_master = objects(drum).filter((r) => t(r["Drum Code"])).map((r) => ({
    code: t(r["Drum Code"]), type: t(r["Drum Type"]), size: t(r["Drum Size (F x b x t x Ft)"]),
    old_cost_per_drum: n(r["Drum Cost per Drum (Rs) – derived"]), std_lengths_m: t(r["Std Lengths seen (m)"]),
    bom_cost_per_drum: n(r["BOM Drum Cost (Rs) w.e.f. 04-Nov-2026"]), bom_cost_blank: t(r["BOM Drum Cost (Rs) w.e.f. 04-Nov-2026"]) === "",
    making_charge: n(r["Making charge (Rs)"]), bom_basis: t(r["BOM cost basis"]), rate_status: t(r["Rate status"]),
  }));
  src("drum_master", "costings", "DRUM MASTER", drum_master.length);
  const drums_per_truck = objects(dpt).filter((r) => t(r["TRUCK_TYPE"])).map((r) => ({
    truck_type: t(r["TRUCK_TYPE"]).toUpperCase(), drum_type: t(r["DRUM_TYPE"]), drum_size: t(r["DRUM_SIZE"]), max_drums: n(r["MAX_DRUMS_PER_TRUCK"]),
    typical_drums: n(r["TYPICAL_DRUMS_PER_TRUCK"]), wt_per_drum_kg: n(r["WT_PER_DRUM_KG"]), truck_cap_t: n(r["TRUCK_CAP_T"]), reqs_seen: n(r["REQS_SEEN"]),
  }));
  src("drums_per_truck", "costings", "DRUMS PER TRUCK MASTER", drums_per_truck.length);
  const freight_rates = objects(fr).filter((r) => t(r["TO_LOC"])).map((r) => ({
    from: t(r["FROM"]).toUpperCase(), to_loc: t(r["TO_LOC"]).toUpperCase(), to_pin: t(r["TO_PIN"]), vehicle: t(r["VEHICLE"]).toUpperCase(), km: n(r["KM"]),
    last_fo_date: day(r["LAST_FO_DATE"]), last_fo: t(r["LAST_FO"]), trips: n(r["TRIPS_TOTAL"]), last_rate: n(r["LAST_RATE_PER_TRUCK"]),
    median_rate: n(r["MEDIAN_RATE_PER_TRUCK"]), basis: t(r["BASIS"]), rate_per_truck: n(r["RATE_FOR_COSTING_PER_TRUCK"]), rs_per_mt: n(r["RS_PER_MT_FOR_COSTING"]),
  }));
  src("freight_rates", "costings", "FREIGHT RATES", freight_rates.length);
  const freight_abnormal = objects(fa).filter((r) => t(r["FO"])).map((r) => ({ type: t(r["TYPE"]), fo: t(r["FO"]), fo_date: day(r["FO_DATE"]), to_loc: t(r["TO_LOC"]).toUpperCase(), to_pin: t(r["TO_PIN"]), vehicle: t(r["VEHICLE"]).toUpperCase() }));
  src("freight_abnormal", "costings", "FREIGHT ABNORMAL", freight_abnormal.length);
  const touhid_items = objects(ti).filter((r) => t(r["ITEM CODE"])).map((r) => ({
    docket: `ENQ-${t(r["Docket"])}`, file_id: t(r["Touhid file id"]), item_code: t(r["ITEM CODE"]), item_name: t(r["PROPOSE ERP ITEM NAME"]),
    drum_per_km: n(r["Drum/km"]), total_rm: n(r["Total RM cost/km"]), firm_pct: n(r["FIRM %"]), mfg_pct: n(r["MFG %"]), prof_pct: n(r["PROF %"]),
    intt_pct: n(r["Intt %"]), insp_pct: n(r["Insp %"]), ttr_pct: n(r["TTR %"]), exw: n(r["EXW/km"]), freight: n(r["Freight/km"]), qty: n(r["QTY"]),
  }));
  src("touhid_items", "costings", "TOUHID ITEMS", touhid_items.length, { note: "precedents only (Touhid's MFG %, interest etc. per docket and item)" });

  const [ncb, mrp] = await read("bom", ["'NON CHAIN BOM'!A1:HZ", "'MRP/IS'!A2:AN"]);
  const heads = header(ncb, 1), rms = header(ncb, 2);
  const totalAt = rms.indexOf("TOTAL"), nameAt = rms.findIndex((h) => /Calculated BOM Name/i.test(h)) >= 0 ? rms.findIndex((h) => /Calculated BOM Name/i.test(h)) : heads.findIndex((h) => /Calculated BOM Name/i.test(h));
  const non_chain_bom = ncb.slice(3).filter((r) => t(r[0]) && t(r[3])).map((r) => ({
    fg_item: t(r[0]), item_schedule: t(r[1]), item_name: t(r[2]), bom_code: t(r[3]), is_bom_total: n(r[4]), total: n(r[totalAt]),
    calculated_name: nameAt >= 0 ? t(r[nameAt]) : null,
    lines: rms.flatMap((rm, i) => (i > totalAt && (nameAt < 0 || i < nameAt) && n(r[i]) ? [{ erp_rm: rm, head: heads[i] || null, kg_per_km: n(r[i]) }] : [])),
  }));
  src("non_chain_bom", "bom", "NON CHAIN BOM", non_chain_bom.length);
  const mh = header(mrp);
  const mrp_is = mrp.slice(1).filter((r) => t(r[2])).map((r) => ({
    is_bom_id: t(r[0]) || null, level3: t(r[1]), item_code: t(r[2]), item_name: t(r[3]), cores: t(r[4]), sqmm: t(r[5]), voltage: t(r[6]), metal: t(r[7]), armour: t(r[8]), insulation: t(r[9]),
    total: n(r[10]), heads: Object.fromEntries(mh.flatMap((h, i) => (i > 10 && i < 38 && n(r[i]) ? [[h, n(r[i])]] : []))), observation: t(r[39]) || null,
  }));
  src("mrp_is", "bom", "MRP/IS", mrp_is.length);

  let erp_bom: Record<string, { erp_rm: string; code: string; qty: number | null; um: string }[]> = {};
  let mc_drums: Record<string, unknown>[] = [];
  try {
    const [rmMaster, bomData] = await Promise.all([sfg("oracle_bom_rm_master"), sfg("load_bom_data")]);
    for (const r of rmMaster) {
      const id = t(r.BOM_ID);
      if (!id) continue;
      (erp_bom[id] ??= []).push({ erp_rm: t(r.RM_NAME), code: t(r.BOM_ITEM_CODE), qty: n(r.QTYUNIT), um: t(r.UM) });
    }
    mc_drums = bomData.filter((r) => t(r.item_code)).map((r) => ({ contract_no: t(r.contract_no), item_code: t(r.item_code), bom_id: t(r.bom_id), drum_code: t(r.drum_code) || null, drum_name: t(r.drum_name) || null, packing_m: n(r.packing_leanth) }));
    src("erp_bom", null, "oracle_bom_rm_master", rmMaster.length, { note: "ERP BOM lines per BOM_ID; used to cross-check NON CHAIN BOM (Power BI 'BOM Approval (P)' is not readable here)" });
    src("mc_drums", null, "load_bom_data", mc_drums.length, { note: "drum code and packing length fixed at MC stage per contract item (precedent only)" });
  } catch (e) {
    erp_bom = {}; mc_drums = [];
    sources.erp_bom = { error: (e as Error).message };
  }

  const MON: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  const erpDay = (v: Cell) => {
    const m = /^(\d{1,2})-([a-z]{3})-(\d{4})$/i.exec(t(v));
    return m && MON[m[2].toLowerCase()] ? `${m[3]}-${MON[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}` : day(v);
  };
  const [qtn] = await read("erp", ["'QTN DUMP'!A1:T"]);
  const erp_quotes = objects(qtn).flatMap((r) => {
    const d = erpDay(r["QUOTATION_DATE"]);
    return d && d >= ERP_QUOTES_FROM ? [{ quotation_no: t(r["QUOTATION_NO"]), quote_date: d, slno: n(r["SLNO"]), enquiry_no: t(r["ENQUIRY_NO"]), tender_vrno: t(r["TENDER_VRNO"]) || null,
      client: t(r["CLIENT"]), item_code: t(r["ITEM_CODE"]), item_name: t(r["ITEM_NAME"]), um: t(r["UM"]), qty: n(r["QUOTATION_QTY"]), rate: n(r["RATE"]),
      value: n(r["QUOTATION_VALUE"]), material_amt: n(r["MATERIAL_AMT"]), contract_no: t(r["CONTRACT_NO"]) || null, closed: t(r["CLOSED_FLAG"]) }] : [];
  });
  src("erp_quotes", "erp", "QTN DUMP", erp_quotes.length, { from: ERP_QUOTES_FROM, last_date: erp_quotes.reduce((a, q) => (q.quote_date > a ? q.quote_date : a), "") });

  const [dockets, items] = await Promise.all([readDockets(), readItems()]);
  src("dockets", "costings", dockets.source, dockets.rows.length);
  src("docket_items", "costings", items.source, items.rows.length);

  const snapshot = {
    built_at: readAt, built_by: "tools/costing/refresh_inputs.ts", read_only: true, sources,
    daily_rm_rates: daily, daily_mkt_cp: mkt, pv_index, pv_date_rules,
    drum_master, drums_per_truck, freight_rates, freight_abnormal, touhid_items,
    non_chain_bom, mrp_is, erp_bom, mc_drums, erp_quotes, dockets: dockets.rows, docket_items: items.rows,
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(snapshot));
  for (const [k, v] of Object.entries(sources)) console.log(k.padEnd(18), JSON.stringify(v));
  console.log("written", out);
}

main().catch((e) => { console.error(String((e as Error)?.message ?? e)); process.exit(1); });
