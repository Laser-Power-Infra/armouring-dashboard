// npm run cards:polypark: a new Poly Park card issue from the HT plan, in the Kharagpur card templates, and the sheet's
// lots into the Poly Park Club & Run. The pages pick it up when their cache refreshes (at most 30 min), or at once
// after the cards' "New version" button.
import { dbFor } from "../lib/db.ts";
import { makePpCards } from "../lib/dhulagori/make-cards.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const db = dbFor("dhulagori");
const r = await makePpCards(db, "cards:polypark");
console.log(r.issue ? { issue: r.issue } : "Plan unchanged since the last issue: none made", { club: r.club });
await db.$disconnect();
