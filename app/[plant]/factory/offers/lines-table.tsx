"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { INSPECTION_LABEL, PART_CHOICE_LABEL, type InspectionChoice, type PartChoice } from "@/lib/sales/offer-plan";
import type { Row } from "@/lib/tables/shared";
import { raiseOffer, setInspection, setPartChoice } from "./actions";
import { dayOr, NOT_COVERED } from "./cells";

const CELLS = { readyBy: dayOr("readyBy", NOT_COVERED), offerOn: dayOr("offerOn", NOT_COVERED), fullDate: dayOr("fullDate", NOT_COVERED) };

/** Offer lines with, per line: part offer and inspection dropdowns, and Raise offer. */
export function OfferLinesTable({ table, canEdit, today }: { table: ServerDataTableProps; canEdit: boolean; today: string }) {
  return <ServerDataTable {...table} cells={CELLS} rowActions={{ header: "Part offer · inspection · raise", width: 220, cell: (r) => <LineActions key={String(r.key)} row={r} canEdit={canEdit} today={today} /> }} />;
}

function LineActions({ row, canEdit, today }: { row: Row; canEdit: boolean; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const contractNo = String(row.contractNo);
  const slno = Number(row.slno);
  const run = (fn: () => Promise<string | null>, after?: () => void) =>
    start(async () => {
      const e = await fn();
      setError(e);
      if (!e) {
        after?.();
        router.refresh();
      }
    });
  const title = canEdit ? undefined : "Needs the Offers to raise right";
  return (
    <div className="flex flex-col gap-1">
      <Select aria-label={`Part offer for ${contractNo} / ${slno}`} value={String(row.partChoice)} disabled={!canEdit || pending} title={title} onChange={(e) => run(() => setPartChoice(contractNo, slno, e.target.value))} className="w-full min-w-0">
        {(Object.keys(PART_CHOICE_LABEL) as PartChoice[]).map((k) => (
          <option key={k} value={k}>
            {PART_CHOICE_LABEL[k]}
          </option>
        ))}
      </Select>
      <Select aria-label={`Inspection for ${contractNo} / ${slno}`} value={String(row.inspection)} disabled={!canEdit || pending} title={title} onChange={(e) => run(() => setInspection(contractNo, slno, e.target.value))} className="w-full min-w-0">
        {(Object.keys(INSPECTION_LABEL) as InspectionChoice[]).map((k) => (
          <option key={k} value={k}>
            {INSPECTION_LABEL[k]}
          </option>
        ))}
      </Select>
      {canEdit && !open && Number(row.toOffer) > 0 && (
        <Button variant="quiet" onClick={() => setOpen(true)} className="h-8 justify-start px-1">
          Raise offer
        </Button>
      )}
      {open && <RaiseForm row={row} today={today} pending={pending} onCancel={() => setOpen(false)} onSave={(f) => run(() => raiseOffer({ contractNo, slno, ...f }), () => setOpen(false))} />}
      {error && <span className="text-caption text-critical">{error}</span>}
    </div>
  );
}

type RaiseFields = { mcNo: string; qty: string; offerDate: string; stockFrom: string; note: string };

function RaiseForm({ row, today, pending, onCancel, onSave }: { row: Row; today: string; pending: boolean; onCancel: () => void; onSave: (f: RaiseFields) => void }) {
  const mcs = String(row.mcNos ?? "").split(",").map((m) => m.trim()).filter((m) => m && m !== "–");
  const proposed = String(row.offerOn ?? "");
  const [f, setF] = useState<RaiseFields>({
    mcNo: mcs[0] ?? "",
    qty: String(Math.round(Number(row.qtyOn || row.offer || 0) * 1000) / 1000 || ""),
    offerDate: proposed && proposed >= today ? proposed : today,
    stockFrom: Number(row.fromStock) > 0 ? "own" : Number(row.clientStock) > 0 ? "same client" : Number(row.itemStock) > 0 ? "same item" : "production",
    note: "",
  });
  const set = (k: keyof RaiseFields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="space-y-1 rounded-control border border-line-2 bg-ground p-1.5">
      <Input aria-label="MC no." placeholder="MC no." value={f.mcNo} onChange={set("mcNo")} list={`mcs-${row.key}`} className="w-full min-w-0" />
      <datalist id={`mcs-${row.key}`}>
        {mcs.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <Input aria-label="Qty to offer" type="number" min={0} step="any" value={f.qty} onChange={set("qty")} className="w-full min-w-0" />
      <Input aria-label="Offer date" type="date" min={today} value={f.offerDate} onChange={set("offerDate")} className="w-full min-w-0" />
      <Select aria-label="Stock from" value={f.stockFrom} onChange={set("stockFrom")} className="w-full min-w-0">
        <option value="own">Own MC stock</option>
        <option value="same client">Same client, same item</option>
        <option value="same item">Same item, other client</option>
        <option value="production">Ready from production</option>
      </Select>
      <Input aria-label="Note" placeholder="Note (optional)" value={f.note} onChange={set("note")} className="w-full min-w-0" />
      <div className="flex gap-1">
        <Button variant="primary" loading={pending} onClick={() => onSave(f)} className="h-8 px-2">
          Raise
        </Button>
        <Button variant="quiet" onClick={onCancel} className="h-8 px-2">
          Cancel
        </Button>
      </div>
    </div>
  );
}
