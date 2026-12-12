"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { Row } from "@/lib/tables/shared";
import { editHref } from "./_access";
import { checkMailNowAction, createFromMailAction, ignoreMailAction, linkMailAction, type MailActionResponse } from "./actions";

const link = "font-medium text-accent-ink hover:underline";
const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
const DocketLink = ({ docket }: { docket: string }) => (docket ? <Link href={editHref(docket)} className={link}>{docket}</Link> : <>–</>);

/** "Created in the dashboard" (laser-tender app/enquiries/new/page.tsx:25-30): the docket opens its edit page. */
export function NewEnquiriesTable({ props }: { props: ServerDataTableProps }) {
  return <ServerDataTable {...props} cells={{ docket: (r) => <DocketLink docket={str(r.docket)} /> }} />;
}

/** "Item lines" (laser-tender app/enquiries/[docket]/edit/page.tsx:142-172): Edit on dashboard-owned lines only. */
export function ItemLinesTable({ props, base, mayWrite }: { props: ServerDataTableProps; base: string; mayWrite: boolean }) {
  return (
    <ServerDataTable
      {...props}
      rowActions={{
        header: "",
        width: 80,
        cell: (r) =>
          mayWrite && r.master === "dashboard" ? (
            <Link href={`${base}?item=${r.id}`} className={link}>
              Edit<span className="sr-only"> line #{String(r.id)}</span>
            </Link>
          ) : null,
      }}
    />
  );
}

// ---------------------------------------------------------------- enquiry mails (laser-tender components/MailActions.tsx)
function useRun() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<MailActionResponse>) =>
    start(async () => {
      const res = await fn();
      setMessage(res.success ? { ok: true, text: res.message ?? "Done" } : { ok: false, text: res.error ?? "Could not do that" });
    });
  return { message, pending, run };
}

const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m ? (
    <span role={m.ok ? "status" : "alert"} className={`text-caption ${m.ok ? "text-ink-2" : "text-critical"}`}>
      {m.text}
    </span>
  ) : null;

/** laser-tender components/MailActions.tsx:20. Reads the feed now instead of waiting for the next scheduled run. */
export function CheckMailButton() {
  const { message, pending, run } = useRun();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button loading={pending} onClick={() => run(checkMailNowAction)}>
        {pending ? "Checking mail..." : "Check mail now"}
      </Button>
      <Msg m={message} />
    </span>
  );
}

/** laser-tender components/MailActions.tsx:31. What a person can do with a mail that has no enquiry yet; `candidates` are dockets it may belong to. */
function MailActions({ threadId, subject, candidates }: { threadId: string; subject: string; candidates: string[] }) {
  const { message, pending, run } = useRun();
  const [docket, setDocket] = useState(candidates[0] ?? "");
  return (
    <div className="flex min-w-[300px] flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1">
        <Input value={docket} onChange={(e) => setDocket(e.target.value)} placeholder="ENQ-..." aria-label={`Docket to link "${subject}" to`} list={`cand-${threadId}`} className="h-8 w-[150px]" />
        <datalist id={`cand-${threadId}`}>
          {candidates.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Button className="h-8" disabled={pending || !docket.trim()} onClick={() => run(() => linkMailAction(threadId, docket))}>
          Link
        </Button>
        <Button className="h-8" disabled={pending} onClick={() => run(() => createFromMailAction(threadId))}>
          Create enquiry
        </Button>
        <Button className="h-8" disabled={pending} onClick={() => run(() => ignoreMailAction(threadId))}>
          Ignore
        </Button>
      </div>
      {pending ? <span className="text-caption text-ink-2">Working...</span> : <Msg m={message} />}
    </div>
  );
}

const ACTIONABLE = new Set(["To review", "Waiting", "Ignored"]); // laser-tender app/enquiries/mails/page.tsx:53

/** The enquiry-mails table (tq-enquiry-mails) with laser-tender's cells: attachment links, docket link, actions. */
export function MailTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        // laser-tender app/enquiries/mails/page.tsx:42-50: one link per attachment, only https links
        files: (r) => {
          const names = str(r.files).split(",").map((s) => s.trim()).filter(Boolean);
          const links = str(r.links).split(",").map((s) => s.trim());
          return names.length ? (
            <span className="flex flex-col">
              {names.map((n, i) =>
                /^https:\/\//.test(links[i] ?? "") ? (
                  <a key={i} href={links[i]} target="_blank" rel="noopener noreferrer" className={link}>
                    {n}
                  </a>
                ) : (
                  <span key={i}>{n}</span>
                ),
              )}
            </span>
          ) : (
            "–"
          );
        },
        enquiry: (r) => <DocketLink docket={str(r.enquiry)} />,
      }}
      rowActions={
        mayWrite
          ? {
              header: "Actions",
              width: 340,
              cell: (r) => {
                if (!ACTIONABLE.has(str(r.status))) return null;
                let candidates: string[] = [];
                try {
                  const c = JSON.parse(str(r.candidates) || "[]");
                  if (Array.isArray(c)) candidates = c.map(String);
                } catch {}
                return <MailActions threadId={str(r.threadId)} subject={str(r.subject)} candidates={candidates} />;
              },
            }
          : undefined
      }
    />
  );
}
