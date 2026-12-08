"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { saveDelivery, saveDeliveryRules } from "./actions";

type Row = Record<string, string | number | null>;

export function DeliveryTable({ columns, rows, canEdit, initialFilters }: { columns: SortColumn[]; rows: Row[]; canEdit: boolean; initialFilters?: Record<string, string> }) {
  return (
    <SortTable
      fit
      label="Production orders"
      columns={columns}
      rows={rows}
      rowKey="key"
      initialFilters={initialFilters}
      defaultSort={{ key: "issuedOn", dir: "asc" }}
      empty="No open production order."
      action={{ label: "Record", render: (r) => <Editor row={r} canEdit={canEdit} /> }}
    />
  );
}

function Editor({ row, canEdit }: { row: Row; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [loc, setLoc] = useState(String(row.location ?? ""));
  const [notKnown, setNotKnown] = useState(row.notKnown === 1);
  const [di, setDi] = useState(String(row.expectedDiDate ?? ""));
  const [error, setError] = useState<string | null>(null);
  if (!canEdit) return null;
  if (!open)
    return (
      <Button variant="quiet" className="h-8 justify-start px-1" onClick={() => setOpen(true)}>
        {row.state === "Recorded" || row.state === "Not known yet" ? "Change" : "Record location"}
      </Button>
    );
  return (
    <div className="space-y-1 rounded-control border border-line-2 bg-ground p-1.5">
      <Input aria-label="Delivery location" placeholder="Delivery location / store" value={loc} onChange={(e) => setLoc(e.target.value)} disabled={notKnown} className="w-full min-w-0" />
      <Checkbox label="Not known yet (store fixed by DI)" checked={notKnown} onChange={(e) => setNotKnown(e.target.checked)} />
      {notKnown && <Input aria-label="Expected DI date" type="date" value={di} onChange={(e) => setDi(e.target.value)} className="w-full min-w-0" />}
      <div className="flex gap-1">
        <Button variant="primary" loading={pending} className="h-8 px-2" onClick={() => start(async () => { const e = await saveDelivery({ prodOrder: String(row.prodOrder), location: notKnown ? "" : loc, notKnown, expectedDiDate: notKnown ? di : "" }); setError(e); if (!e) { setOpen(false); router.refresh(); } })}>
          Save
        </Button>
        <Button variant="quiet" className="h-8 px-2" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error && <span className="text-caption text-critical">{error}</span>}
    </div>
  );
}

export function DeliveryRulesForm({ days, owner, canEdit }: { days: number; owner: string; canEdit: boolean }) {
  const router = useRouter();
  const [d, setD] = useState(String(days));
  const [o, setO] = useState(owner);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Days after issue">
        <Input type="number" min={0} max={30} step={1} value={d} onChange={(e) => setD(e.target.value)} disabled={!canEdit} className="w-28" />
      </Field>
      <Field label="Owner">
        <Input value={o} onChange={(e) => setO(e.target.value)} disabled={!canEdit} className="w-48" />
      </Field>
      {canEdit ? (
        <Button variant="primary" loading={pending} onClick={() => start(async () => { const e = await saveDeliveryRules({ days: d, owner: o }); setError(e); if (!e) router.refresh(); })}>
          Save
        </Button>
      ) : (
        <p className="text-caption text-ink-2">Changing these needs the IS rules right.</p>
      )}
      {error && <p className="w-full text-label text-critical">{error}</p>}
    </div>
  );
}
