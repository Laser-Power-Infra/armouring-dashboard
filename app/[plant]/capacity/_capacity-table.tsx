"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { dateTime, km } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";

const qu = (v: Row[string], um: Row[string]) => (typeof v === "number" ? `${km(v, 2)} ${String(um).toLowerCase()}` : "–");

/** Capacity per machine; the MD confirms, changes or withdraws a machine's figure from its row. */
export function CapacityTable({ props, normalLabel, confirm }: { props: ServerDataTableProps; normalLabel: string | null; confirm?: (f: FormData) => Promise<void> }) {
  return (
    <ServerDataTable
      {...props}
      cells={{ at: (r) => (r.at ? dateTime(new Date(String(r.at))) : "–") }}
      rowActions={
        confirm && normalLabel
          ? {
              header: "",
              width: 280,
              cell: (r) => (
                <details>
                  <summary className="cursor-pointer whitespace-nowrap text-label text-accent-ink">{r.confirmed ? "Change" : r.enough ? "Confirm" : "Enter capacity"}</summary>
                  <form action={confirm} className="mt-2 flex w-60 flex-col gap-2">
                    <input type="hidden" name="machine" value={String(r.code)} />
                    <input type="hidden" name="um" value={String(r.um)} />
                    {r.enough ? (
                      <Field label="Capacity to use">
                        <Select name="basis" defaultValue="normal" className="w-full">
                          <option value="normal">
                            Normal ({normalLabel}): {qu(r.normal, r.um)}
                          </option>
                          <option value="best">Best day: {qu(r.best, r.um)}</option>
                          <option value="custom">My own value (enter below)</option>
                        </Select>
                      </Field>
                    ) : (
                      <input type="hidden" name="basis" value="custom" />
                    )}
                    <Field label={r.enough ? `Own value, ${r.um} per working day` : `Capacity, ${r.um} per working day`}>
                      <Input name="value" type="number" step="any" min={0} required={!r.enough} inputMode="decimal" />
                    </Field>
                    <Field label="Reason">
                      <Input name="note" required maxLength={500} />
                    </Field>
                    <Button type="submit" variant="primary">
                      Confirm
                    </Button>
                  </form>
                  {r.confirmed && (
                    <form action={confirm} className="mt-3 flex w-60 flex-col gap-2 border-t border-line pt-3">
                      <input type="hidden" name="machine" value={String(r.code)} />
                      <input type="hidden" name="um" value={String(r.um)} />
                      <input type="hidden" name="basis" value="withdraw" />
                      <Field label="Reason for withdrawing">
                        <Input name="note" required maxLength={500} />
                      </Field>
                      <Button type="submit">Withdraw confirmation</Button>
                    </form>
                  )}
                </details>
              ),
            }
          : undefined
      }
    />
  );
}
