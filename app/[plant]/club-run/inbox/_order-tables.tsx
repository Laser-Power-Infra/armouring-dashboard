"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { ActionButton } from "../_controls";
import type { holdOrder, removeOrder } from "../actions";

/** Held orders; the MD releases one from its row. */
export function HeldTable({ props, release }: { props: ServerDataTableProps; release?: typeof holdOrder }) {
  return <ServerDataTable {...props} rowActions={release ? { header: "", cell: (r) => <ActionButton action={release.bind(null, String(r.prodOrder), false)}>Release</ActionButton> } : undefined} />;
}

/** Orders with nothing left at Kharagpur and in no lot; removed only on the MD's word. */
export function DoneTable({ props, remove }: { props: ServerDataTableProps; remove?: typeof removeOrder }) {
  return <ServerDataTable {...props} rowActions={remove ? { header: "", cell: (r) => <ActionButton action={remove.bind(null, String(r.prodOrder))}>Remove</ActionButton> } : undefined} />;
}
