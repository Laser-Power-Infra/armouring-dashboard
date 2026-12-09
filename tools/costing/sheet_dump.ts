// Read-only dump of a Google Sheet's structure, formulas and formatted values (spreadsheets.readonly scope).
// Usage: npx tsx --env-file=.env.local tools/costing/sheet_dump.ts <spreadsheetId> meta
//        npx tsx --env-file=.env.local tools/costing/sheet_dump.ts <spreadsheetId> range "<A1 range>" [outfile.json]
import { google } from "googleapis";
import { writeFileSync } from "node:fs";

function auth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\n/g, "\n");
  if (!email || !key) throw new Error("service account env not set");
  return new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
}

async function main() {
  const [id, mode, range, out] = process.argv.slice(2);
  const sheets = google.sheets({ version: "v4", auth: auth() });
  if (mode === "meta") {
    const r = await sheets.spreadsheets.get({ spreadsheetId: id, fields: "properties.title,sheets.properties(title,sheetId,gridProperties,hidden)" });
    console.log(r.data.properties?.title);
    for (const s of r.data.sheets ?? []) {
      const p = s.properties!;
      console.log(`${p.title}\t${p.gridProperties?.rowCount}x${p.gridProperties?.columnCount}${p.hidden ? "\thidden" : ""}`);
    }
    return;
  }
  const ranges = range.split("||");
  const [f, v] = await Promise.all([
    sheets.spreadsheets.values.batchGet({ spreadsheetId: id, ranges, valueRenderOption: "FORMULA" }),
    sheets.spreadsheets.values.batchGet({ spreadsheetId: id, ranges, valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" }),
  ]);
  const res = ranges.map((r, i) => ({ range: f.data.valueRanges?.[i]?.range, formula: f.data.valueRanges?.[i]?.values ?? [], value: v.data.valueRanges?.[i]?.values ?? [] }));
  if (out) writeFileSync(out, JSON.stringify(res));
  else console.log(JSON.stringify(res));
}
main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
