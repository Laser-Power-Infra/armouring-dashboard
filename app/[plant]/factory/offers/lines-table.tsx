"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Select } from "@/components/ui/field";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { PART_CHOICE_LABEL, type PartChoice } from "@/lib/sales/offer-plan";
import { setPartChoice } from "./actions";

type Row = Record<string, string | number | null>;

/** Offer lines with a dropdown per line: part offer acceptable, not acceptable, or as per the contract's order value. */
export function OfferLinesTable({ columns, rows, canEdit }: { columns: SortColumn[]; rows: Row[]; canEdit: boolean }) {
  return (
    <SortTable
      label="Offer lines"
      columns={columns}
      rows={rows}
      rowKey="key"
      defaultSort={{ key: "offer", dir: "desc" }}
      empty="Nothing to offer today."
      fit
      action={{ label: "Part offer", render: (r) => <PartPicker contractNo={String(r.contractNo)} slno={Number(r.slno)} value={r.partChoice as PartChoice} canEdit={canEdit} /> }}
    />
  );
}

function PartPicker({ contractNo, slno, value, canEdit }: { contractNo: string; slno: number; value: PartChoice; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const change = (v: string) =>
    start(async () => {
      const e = await setPartChoice(contractNo, slno, v);
      setError(e);
      if (!e) router.refresh();
    });
  return (
    <div className="flex flex-col gap-1">
      <Select aria-label={`Part offer for ${contractNo} / ${slno}`} value={value} disabled={!canEdit || pending} onChange={(e) => change(e.target.value)} title={canEdit ? undefined : "Needs the Offers to raise right"} className="w-full min-w-32">
        {(Object.keys(PART_CHOICE_LABEL) as PartChoice[]).map((k) => (
          <option key={k} value={k}>
            {PART_CHOICE_LABEL[k]}
          </option>
        ))}
      </Select>
      {error && <span className="text-caption text-critical">{error}</span>}
    </div>
  );
}
