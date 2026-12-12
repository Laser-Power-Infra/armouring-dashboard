// npm run sync:tender [-- <step>] [-- --dry]: the tender daily job (lib/tender/sync/daily.ts) from an office machine. The SFG Data API,
// the tender executive database and the costing share are LAN-only, so the deployed app cannot run those steps; run this on the LAN.
//   node scripts/tender-sync.ts                 whole daily job (Smartsheet, allocation, Google Sheets, supply history, logistics, recost)
//   node scripts/tender-sync.ts logistics       one step: smartsheet | gsheets | supply | logistics
//   node scripts/tender-sync.ts gsheets --dry   read the source, print what would change, write nothing
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { runTenderDaily, type Step } from "../lib/tender/sync/daily.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const db = new PrismaClient({ adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) });
const STEPS: Step[] = ["smartsheet", "gsheets", "supply", "logistics"];
const only = process.argv.slice(2).find((a) => !a.startsWith("--")) as Step | undefined;
if (only && !STEPS.includes(only)) throw new Error(`Unknown step "${only}": one of ${STEPS.join(", ")}`);
const result = await runTenderDaily(db, { only, dryRun: process.argv.includes("--dry") });
console.log(JSON.stringify(result, (k, v) => (k === "rows" ? undefined : v), 2));
await db.$disconnect();
process.exit(result.success ? 0 : 1);
