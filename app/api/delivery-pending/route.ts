import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { loadDelivery } from "@/lib/sales/delivery-data";

/** MD R6: production orders whose delivery location is still pending, for the banner on every page. Signed-in users only. */
export async function GET() {
  await connection();
  if (!(await auth())?.user?.email) return Response.json({ ok: false, error: "sign in" }, { status: 401 });
  const { rows, rules, pending, overdue } = await loadDelivery(db);
  const list = rows
    .filter((r) => r.state === "Pending" || r.state === "Overdue")
    .sort((a, b) => (a.issuedOn ?? "").localeCompare(b.issuedOn ?? ""))
    .slice(0, 8)
    .map((r) => ({ prodOrder: r.prodOrder, party: r.party, issuedOn: r.issuedOn, daysPending: r.daysPending, state: r.state }));
  return Response.json({ ok: true, pending, overdue, owner: rules.owner, days: rules.days, list });
}
