// Reads the REFERENCE KEYS for the LPI document map INTO this PC (read-only) and saves them as JSON in <outDir>.
// Nothing from the file server is sent anywhere: this script only downloads document numbers from
//   - Google Sheet "TENDER DUMP (Copy - auto sync)" tabs TENDER DUMP, QTN DUMP, CONT DUMP, GRN (service account, read-only)
//   - SFG Data API (LAN, read-only): open contract / MC / production order / offer / inspection / DI / invoice views
//   - Tender Executive Dashboard (LAN, plain GET): /api/executive-tenders and /api/emd (never /api/credentials)
// Run from the repo root:  npx tsx --env-file=.env.local tools/server-map/fetch_refs.ts "<LPI_Document_Map>\refs"
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { batchGet, newestSheetTitled } from "../../lib/sheets/client.ts";
import { readTable } from "../../lib/dhulagori/source.ts";

const SHEET = "1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w";
const TABS = ["TENDER DUMP", "QTN DUMP", "CONT DUMP", "GRN"];
const SFG = [
  "oracle_open_contract",
  "oracle_bal_mc_ag_contract",
  "oracle_open_mc",
  "oracle_prod_ord_ag_open_mc",
  "oracle_balance_insp_ag_offer",
  "oracle_balance_di_ag_ic",
  "oracle_balance_inv_ag_di",
];
const DASHBOARD = "http://192.168.1.190:3126";

const out = process.argv[2];
if (!out) throw new Error("usage: fetch_refs.ts <outDir>");
mkdirSync(out, { recursive: true });
const save = (name: string, rows: unknown) => writeFileSync(join(out, `${name}.json`), JSON.stringify(rows));

function toRows(values: unknown[][]): Record<string, unknown>[] {
  const [head = [], ...rest] = values;
  const cols = head.map((h) => String(h ?? "").trim());
  return rest.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null])));
}

async function main() {
  for (const tab of TABS) {
    try {
      const [values] = await batchGet(SHEET, [`'${tab}'`]);
      const rows = toRows(values);
      save(`sheet_${tab.replace(/\s+/g, "_")}`, rows);
      console.log(`sheet ${tab}: ${rows.length} rows`);
    } catch (e) {
      console.log(`sheet ${tab}: FAILED ${(e as Error).message}`);
    }
  }
  // ERP item list used for enquiries / tenders (Puja: "the item list is SALES ENQUIRY ITEM LIST ERP 11")
  try {
    const sheet = await newestSheetTitled("SALES ENQUIRY ITEM LIST ERP 11");
    if (sheet) {
      const [values] = await batchGet(sheet.id, ["A:Z"]);
      const rows = toRows(values);
      save("sheet_ITEM_LIST", rows);
      console.log(`sheet ${sheet.name}: ${rows.length} rows`);
    } else console.log("sheet SALES ENQUIRY ITEM LIST ERP 11: not shared with the service account");
  } catch (e) {
    console.log(`item list: FAILED ${(e as Error).message}`);
  }
  for (const t of SFG) {
    try {
      const rows = await readTable(t);
      save(`sfg_${t}`, rows);
      console.log(`sfg ${t}: ${rows.length} rows`);
    } catch (e) {
      console.log(`sfg ${t}: FAILED ${(e as Error).message}`);
    }
  }
  for (const p of ["/api/executive-tenders", "/api/emd"]) {
    try {
      const res = await fetch(DASHBOARD + p, { signal: AbortSignal.timeout(60_000) });
      const body = await res.json();
      const rows = Array.isArray(body) ? body : (body?.data ?? body?.rows ?? body);
      save(`dash_${p.split("/").pop()}`, rows);
      console.log(`dashboard ${p}: ${Array.isArray(rows) ? rows.length : "?"} rows`);
    } catch (e) {
      console.log(`dashboard ${p}: FAILED ${(e as Error).message}`);
    }
  }
}

main();
