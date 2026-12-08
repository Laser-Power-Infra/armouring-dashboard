"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Data = { pending: number; overdue: number; owner: string; days: number; list: { prodOrder: string; party: string | null; issuedOn: string | null; daysPending: number | null; state: string }[] };

/** MD R6: on top of every page, production orders whose delivery location is still pending. */
export function DeliveryBanner({ plant }: { plant: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    fetch("/api/delivery-pending")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setD(j?.ok ? j : null))
      .catch(() => setD(null));
  }, []);
  if (!d || !d.pending) return null;
  return (
    <div role="alert" className="border-b border-critical bg-critical-bg px-4 py-1.5 text-label text-critical print:hidden sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>
          Delivery location pending: {d.pending} production order{d.pending === 1 ? "" : "s"}
          {d.overdue ? ` (${d.overdue} past ${d.days} days)` : ""}
        </strong>
        <span>Owner: {d.owner}</span>
        <button type="button" onClick={() => setOpen(!open)} className="underline underline-offset-2">
          {open ? "Hide list" : "Show list"}
        </button>
        <Link href={`/${plant}/factory/delivery`} className="font-medium underline underline-offset-2">
          Record locations
        </Link>
      </div>
      {open && (
        <ul className="mt-1 space-y-0.5 text-caption">
          {d.list.map((r) => (
            <li key={r.prodOrder}>
              {r.prodOrder} · {r.party ?? "–"} · issued {r.issuedOn ?? "before 09-Dec-26 (not in the ERP copy)"} · {r.daysPending === null ? "overdue" : `${r.daysPending} days pending`}
            </li>
          ))}
          {d.pending > d.list.length && <li>… and {d.pending - d.list.length} more</li>}
        </ul>
      )}
    </div>
  );
}
