"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Select } from "@/components/ui/field";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { setContractPartChoice } from "./actions";

type Row = Record<string, string | number | null>;

const CHOICES: [string, string][] = [
  ["auto", "As per order value"],
  ["yes", "Part qty allowed"],
  ["no", "Part qty not allowed"],
];

/** By contract, with a part qty allowed / not allowed choice per order that sets each of its open lines. */
export function ContractsTable({ columns, rows, canEdit, initialFilters }: { columns: SortColumn[]; rows: Row[]; canEdit: boolean; initialFilters?: Record<string, string> }) {
  return (
    <SortTable
      key={JSON.stringify(initialFilters ?? {})}
      fit
      label="By contract"
      columns={columns}
      rows={rows}
      rowKey="key"
      initialFilters={initialFilters}
      defaultSort={{ key: "priority", dir: "asc" }}
      empty="No contract has anything left to offer."
      action={{ label: "Part qty", render: (r) => <PartPick row={r} canEdit={canEdit} /> }}
    />
  );
}

function PartPick({ row, canEdit }: { row: Row; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const slnos = String(row.slnos ?? "").split(",").filter(Boolean).map(Number);
  const value = String(row.partPick ?? "auto");
  return (
    <div className="flex flex-col gap-1">
      <Select
        aria-label={`Part qty for ${row.contractNo}`}
        value={value}
        disabled={!canEdit || pending}
        title={canEdit ? undefined : "Needs the Offers to raise right"}
        onChange={(e) => start(async () => { const x = await setContractPartChoice(String(row.contractNo), slnos, e.target.value); setError(x); if (!x) router.refresh(); })}
        className="w-full min-w-0"
      >
        {value === "mixed" && <option value="mixed">Differs by line</option>}
        {CHOICES.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </Select>
      {error && <span className="text-caption text-critical">{error}</span>}
    </div>
  );
}
