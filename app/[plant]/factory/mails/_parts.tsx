"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { Row } from "@/lib/tables/shared";
import { linkMail, readAgain, readMailsNow, unlinkMail } from "./actions";

export function ReadNow() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary" loading={pending} onClick={() => start(async () => setMsg(await readMailsNow()))}>
        {pending ? "Reading mails…" : "Read new mails now"}
      </Button>
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={`text-label ${msg.ok ? "text-good" : "text-critical"}`}>
          {msg.text}
        </span>
      )}
    </div>
  );
}

/** What a row's actions need; `links` arrives as JSON (a table cell holds plain values only). */
type MailRow = { id: number; status: string; url: string; error: string; links: { id: number; prodOrder: string; by: string }[] };
const mailRow = (r: Row): MailRow => ({ id: Number(r.id), status: String(r.status), url: String(r.url ?? ""), error: String(r.error ?? ""), links: JSON.parse(String(r.links ?? "[]")) });

/** Every order mail (the factory-mails table). With the "mails" right one can link an unmatched one to an order, remove a hand link, or have a failed one read again. */
export function MailList({ table, plant, mayEdit }: { table: ServerDataTableProps; plant: string; mayEdit: boolean }) {
  return <ServerDataTable {...table} rowActions={{ header: "", width: 320, cell: (r) => <MailActions row={mailRow(r)} plant={plant} mayEdit={mayEdit} /> }} />;
}

function Err({ text }: { text: string | null }) {
  return text ? (
    <span role="alert" className="text-caption text-critical">
      {text}
    </span>
  ) : null;
}

function MailActions({ row, plant, mayEdit }: { row: MailRow; plant: string; mayEdit: boolean }) {
  const [order, setOrder] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<string | null>, after?: () => void) =>
    start(async () => {
      const why = await f();
      setError(why);
      if (!why) after?.();
    });
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex flex-wrap items-center gap-3">
        <a href={row.url} target="_blank" rel="noreferrer noopener" className="text-label font-medium text-primary hover:underline">
          Open mail
        </a>
        {row.links.map((l) => (
          <span key={l.id} className="inline-flex items-center gap-1">
            <Link href={`/${plant}/factory/orders/${encodeURIComponent(l.prodOrder)}`} className="text-label text-primary hover:underline">
              {l.prodOrder}
            </Link>
            {mayEdit && l.by !== "job" && (
              <Button variant="quiet" className="h-7 px-1.5" loading={pending} onClick={() => run(() => unlinkMail(l.id))} aria-label={`Remove link to ${l.prodOrder}`}>
                ×
              </Button>
            )}
          </span>
        ))}
        {mayEdit && row.status === "Could not read" && (
          <Button variant="quiet" loading={pending} onClick={() => run(() => readAgain(row.id))}>
            Read again
          </Button>
        )}
        {mayEdit && row.status !== "Could not read" && !open && (
          <Button variant="quiet" onClick={() => setOpen(true)}>
            Link to order
          </Button>
        )}
      </span>
      {row.error && row.status !== "Read" && <span className="max-w-xs text-caption text-ink-2">{row.error}</span>}
      {open && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => linkMail(row.id, order), () => (setOpen(false), setOrder("")));
          }}
        >
          <Input value={order} onChange={(e) => setOrder(e.target.value)} placeholder="P726Y-00267" aria-label="Production order no." className="h-8 w-36" required />
          <Button type="submit" variant="primary" className="h-8" loading={pending}>
            Link
          </Button>
          <Button className="h-8" onClick={() => (setOpen(false), setError(null))} disabled={pending}>
            Cancel
          </Button>
        </form>
      )}
      <Err text={error} />
    </div>
  );
}
