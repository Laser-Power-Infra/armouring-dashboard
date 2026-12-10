"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Select } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { Row } from "@/lib/tables/shared";
import { setContractPartChoice } from "./actions";
import { dayOr, NOT_COVERED } from "./cells";

const CHOICES: [string, string][] = [
  ["auto", "As per order value"],
  ["yes", "Part qty allowed"],
  ["no", "Part qty not allowed"],
];

const CELLS = {
  offerOn: dayOr("offerOn", NOT_COVERED),
  readyBy: dayOr("readyBy", NOT_COVERED),
  items: (r: Row) => <span className="whitespace-pre-line">{String(r.items ?? "")}</span>,
};

/** By contract, with a part qty allowed / not allowed choice per order that sets each of its open lines. */
export function ContractsTable({ table, canEdit }: { table: ServerDataTableProps; canEdit: boolean }) {
  return <ServerDataTable {...table} cells={CELLS} rowActions={{ header: "Part qty", width: 190, cell: (r) => <PartPick key={String(r.key)} row={r} canEdit={canEdit} /> }} />;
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
