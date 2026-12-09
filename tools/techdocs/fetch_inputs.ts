// TECH-DOCS master: read-only fetch of the Google Sheets the GTP / CSD / drum-drawing master is built from.
// Writes JSON caches to <OUT>/_work/sheets/ (OUT = the LPI_Tech_Master folder on this PC; never to the repo, never to the cloud).
// Usage (from the repo root): npx tsx --env-file=.env.local tools/techdocs/fetch_inputs.ts "<OUT folder>"
// Scope: spreadsheets.readonly only. Nothing is written back to any sheet.
import { google } from "googleapis";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SOURCES: { key: string; id: string; tabs: string[] }[] = [
  { key: "tender_dump", id: "1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w", tabs: ["QTN DUMP", "TENDER DUMP"] },
  {
    key: "claude_costings",
    id: "108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus",
    tabs: ["ITEM COSTING", "RM DETAIL", "PENDING COSTINGS", "DRUM MASTER", "DRUM LINES (old costings)", "DRUMS PER TRUCK MASTER", "SUMMARY", "CLAUDE COSTING SHEETS", "TOUHID ITEMS", "TOUHID RM", "DRUM BOM COST"],
  },
  { key: "master_bom", id: "1pdw9cLlIS2JsS-5zQxnW2sEtM5THrIF6hPra6mmOGb8", tabs: ["NON CHAIN BOM", "MRP/IS"] },
  { key: "approved_gtp", id: "19eQgzJkM_eAADTVtFQNJoo94D2wTHvdb4_UvZK_RRik", tabs: ["Pree approved GTP", "Utility"] },
  { key: "spec_master", id: "1lxHsPTGTHm4Qq6RpcnmkB-Lm2udZgOTO_PaDEDOJPv4", tabs: ["Specification Master"] },
];

function auth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_KEY not set");
  return new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("usage: fetch_inputs.ts <LPI_Tech_Master folder> [sourceKey]");
  const only = process.argv[3];
  const dir = join(out, "_work", "sheets");
  mkdirSync(dir, { recursive: true });
  // ERP item master (PPT_ITEM_MAST) from the SFG Data API on the LAN (read-only).
  if (!only || only === "erp") {
    const base = process.env.SFG_DATA_API_URL;
    if (base) {
      const key = process.env.SFG_DATA_API_KEY;
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += 50_000) {
        const res = await fetch(`${base.replace(/\/?$/, "/")}oracle_86dca7b4?limit=50000&offset=${offset}`, {
          headers: key ? { "x-api-key": key } : undefined,
          signal: AbortSignal.timeout(180_000),
        });
        if (!res.ok) throw new Error(`item master: HTTP ${res.status}`);
        const page = (await res.json()) as unknown[];
        rows.push(...page);
        if (page.length < 50_000) break;
      }
      writeFileSync(join(dir, "erp__PPT_ITEM_MAST.json"), JSON.stringify({ table: "oracle_86dca7b4", fetched: new Date().toISOString(), rows }));
      console.log(`erp / PPT_ITEM_MAST: ${rows.length} rows`);
    } else console.log("SFG_DATA_API_URL not set - ERP item master skipped");
    if (only === "erp") return;
  }
  const sheets = google.sheets({ version: "v4", auth: auth() });
  for (const s of SOURCES) {
    if (only && s.key !== only) continue;
    for (const tab of s.tabs) {
      const range = `'${tab}'`;
      // FORMATTED_VALUE keeps dates and numbers as the sheet shows them; the builder parses them.
      const r = await sheets.spreadsheets.values.get({ spreadsheetId: s.id, range, valueRenderOption: "FORMATTED_VALUE" });
      const values = r.data.values ?? [];
      const file = join(dir, `${s.key}__${tab.replace(/[^A-Za-z0-9]+/g, "_")}.json`);
      writeFileSync(file, JSON.stringify({ spreadsheetId: s.id, tab, fetched: new Date().toISOString(), values }));
      console.log(`${s.key} / ${tab}: ${values.length} rows`);
    }
  }
}
main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
