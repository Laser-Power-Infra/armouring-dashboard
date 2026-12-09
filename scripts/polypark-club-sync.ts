// npm run sync:polypark: pull Poly Park (Dhulagori) Club & Run orders from the SFG Data API into the plant's own tables.
// Run on the LAN: the deployed app cannot reach the SFG Data API. `--dry` reads and counts, and writes nothing.
import { readSfg } from "../lib/cards/clone.ts";
import { dbFor } from "../lib/db.ts";
import { polyParkTables, syncPolyParkClub } from "../lib/dhulagori/club-sync.ts";
import { latestConductorRules, polyParkConductorJobs, routeJobs, storeConductorJobs } from "../lib/dhulagori/conductor-rules.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const c = await readSfg();
if (!c) throw new Error("Set SFG_DATA_API_URL (or SFG_CLONE_URL) in .env");
if (process.argv.includes("--dry")) {
  const t = polyParkTables(c);
  console.log({ pulledAt: c.pulledAt, orders: t.orders.length, approved: t.orders.filter((o) => o.approved).length, lines: t.lines.length, bomLines: t.bom.length, leftOut: t.left });
} else {
  const db = dbFor("dhulagori");
  console.log(await syncPolyParkClub(db, c));
  // Open conductor jobs for the conductor machine rules (MD 09-Dec-26); machines are worked out when shown.
  const jobs = polyParkConductorJobs(c);
  await storeConductorJobs(db, jobs, c.pulledAt);
  const routed = routeJobs(jobs, await latestConductorRules(db));
  console.log({ conductorJobs: jobs.length, byCode: Object.fromEntries([...Map.groupBy(routed, (j) => j.machine ?? j.code ?? "?")].map(([k, v]) => [k, v.length])) });
  await db.$disconnect();
}
