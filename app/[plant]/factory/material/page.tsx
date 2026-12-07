import Link from "next/link";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { loadReceiptLines, NOT_LINKED, pendingPhotos } from "@/lib/factory/entry-data";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { plantOf } from "@/lib/plant-request";
import { ReceiptEntry } from "../_entry/parts";

export const metadata = { title: "Factory · Material in" };
export const instant = false;
export const maxDuration = 120; // reading photos takes a while

/** Material in: External (intercompany, bought) and In-house tabs. Photos → read → check → save, then the list. */
export default async function MaterialPage({ params, searchParams }: PageProps<"/[plant]/factory/material">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const inhouse = sp.tab === "inhouse";
  const point = inhouse ? "material_inhouse" : "material_external";
  const db = dbFor(plant);
  const me = await factoryMe();
  const [rows, pending] = await Promise.all([loadReceiptLines(db, inhouse), me?.can("material") ? pendingPhotos(db, point, me.email) : Promise.resolve([])]);
  const initialFilters = typeof sp.erpItem === "string" ? { erpItem: sp.erpItem } : undefined;
  const base = `/${plant}/factory/material`;
  const columns: SortColumn[] = [
    { key: "receipt", label: "Receipt", kind: "text", href: base },
    { key: "saved", label: "Saved (IST)", kind: "text" },
    ...(inhouse ? [] : [{ key: "source", label: "Came from", kind: "text" as const, filter: true }]),
    { key: "party", label: inhouse ? "From unit" : "Sent by", kind: "text", filter: true },
    { key: "docNo", label: "Document no.", kind: "text" },
    { key: "docDate", label: "Doc date", kind: "text" },
    { key: "item", label: "Material as written", kind: "text" },
    { key: "erpItem", label: "ERP item", kind: "text", filter: true, tones: { [NOT_LINKED]: "warning" } },
    { key: "qty", label: "Qty", kind: "number", format: "num" },
    { key: "unit", label: "Unit", kind: "text" },
    { key: "weightKg", label: "Net kg", kind: "number", format: "num" },
    { key: "lotNo", label: "Coil / lot / batch", kind: "text" },
    ...(inhouse ? [{ key: "drum", label: "Drum code", kind: "text" as const }] : []),
    { key: "savedBy", label: "Saved by", kind: "text", filter: true },
  ];
  // The erpItem tone only marks "Not linked"; linked items show as plain text.
  const tableRows = rows.map(({ photos, ...r }) => (void photos, r));
  return (
    <FactoryShell plant={plant} page="/material" title="Material in" subtitle="Take photos of the invoice, challan or slip and the tags; the reader fills the form; you check and save.">
      <nav aria-label="Material source" className="flex gap-2">
        {[
          { tab: "", label: "External (intercompany, bought)" },
          { tab: "inhouse", label: "In-house (aluminium, XLPE, PVC, drums)" },
        ].map((t) => (
          <Link key={t.tab} href={t.tab ? `${base}?tab=${t.tab}` : base} aria-current={(t.tab === "inhouse") === inhouse ? "page" : undefined} className={`rounded-control border px-3 py-1.5 text-label ${(t.tab === "inhouse") === inhouse ? "border-primary bg-primary-tint font-medium text-primary" : "border-line-2 text-ink-2 hover:bg-ground"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      <Panel id="entry" title={inhouse ? "New in-house receipt" : "New external receipt"} glyph="list">
        {!me ? <p className="text-label text-ink-2">Sign in to enter material.</p> : me.can("material") ? <ReceiptEntry key={point} plant={plant} point={point} pending={pending} /> : <p className="text-label text-ink-2">{NO_RIGHT("material")}</p>}
      </Panel>
      <Panel id="receipts" title="Received" subtitle="One row per material line. Open a receipt for its photos, the orders that use each item, and to link a line by hand." glyph="list">
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="receipt lines" columns={columns} rows={tableRows} rowKey="key" initialFilters={initialFilters} defaultSort={{ key: "saved", dir: "desc" }} empty="Nothing received yet." />
      </Panel>
    </FactoryShell>
  );
}
