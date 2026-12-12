// npm run sync:drum-stock: ERP stock of drum material (flanges, battens, tie rods, plates) at Kharagpur and Poly Park
// from the SFG Data API STOCK_REPORT, for the Drum purchase board. LAN only; read only on ERP.
import { dbFor } from "../lib/db.ts";
import { syncDrumStock } from "../lib/drum-purchase/erp-stock.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const base = process.env.SFG_DATA_API_URL;
if (!base) throw new Error("Set SFG_DATA_API_URL in .env (LAN only)");
const db = dbFor("kgp");
console.log(await syncDrumStock(db, base.replace(/\/?$/, "/")));
await db.$disconnect();
