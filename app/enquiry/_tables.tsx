"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { Download, ExternalLink, Eye, Mail, Ruler, Sparkles } from "lucide-react";
import { CompareSheet, type Summary } from "./_gtp-compare";
import { PreviewSheet, type AutoTable } from "./_gtp-preview";
import { tableUrl } from "@/lib/tables/client";
import { Button } from "@/components/ui/button";
import { DownloadButton } from "@/components/ui/download";
import { Input } from "@/components/ui/field";
import { SettingsSheet, Sheet } from "@/components/ui/sheet";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Badge, ToggleBadge } from "@/components/ui/badge";
import { Button as SmallButton, cn, FIELD } from "@/components/table/ui";
import { PriceMoveSheet } from "./_price-move";
import { isWebLink, type Row } from "@/lib/tables/shared";
import { deskLinks } from "@/lib/flow/types";
import { RESEARCH_USE } from "@/lib/research/manager";
import { checkMailNowAction, createFromMailAction, ignoreMailAction, linkMailAction, type MailActionResponse } from "./actions";
import { Attachments, type AttachedFile } from "./_attachments";
import { CostingCompareSheet } from "./_costing-compare";
import { editEnquiry } from "./docket/actions";
import type { openDocket } from "./docket/open";
import { runDraftCosting } from "../quotation/costing/[docket]/actions";

/** What the windows of the list need from the server: the docket's details, the Preview and Compare tables of a GTP cell, and whether the reader may run a comparison. */
type GtpCompareProps = { openDocket: typeof openDocket; /** the docket parts given to the reader, C and / or CO (lib/access/columns.ts partsOf); none: no part is shown */ parts?: string[]; auto: AutoTable; table: AutoTable; mayWrite: boolean; /** The same for a docket's costing. */ costing: { table: AutoTable; mayRun: boolean } };
const GtpCompareContext = createContext<GtpCompareProps | null>(null);

const link = "font-medium text-accent-ink hover:underline";
const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
const DocketLink = ({ docket }: { docket: string }) => (docket ? <Link href={deskLinks.enquiry(docket)} className={link}>{docket}</Link> : <>–</>);

/**
 * The enquiry list with laser-tender's edits in its rows (app/page.tsx:1652-1960): Allocated To from the assignee names – permanent
 * once set, and the same party's other unallocated dockets follow – Status, Email, Subject and Contact as text, Reverse Auction and
 * Lost / Still Scope as choices ("Awarded" comes from the contract, so it is not a choice). `clear` = the choice that empties a cell.
 * `mayCost`: a new costing is made from the Auto costing column (user, 16-Dec-26; laser-tender app/page.tsx:2034-2046, the admin only there).
 */
export function EnquiriesTable({ props, assignees, clear, mayCost, compare }: { compare: GtpCompareProps; props: ServerDataTableProps; assignees: string[]; clear: string; mayCost: boolean }) {
  return (
    <GtpCompareContext value={compare}><DocketWindow>
    <ServerDataTable
      {...props}
      expand={DOCKET_ITEMS}
      cells={{ ...DOCKET_CELL, ...costingCell(mayCost), ...docCells }}
      edit={{
        key: "docketNumber",
        options: { allocatedTo: assignees },
        locked: (r, c) => (c === "allocatedTo" ? !!str(r.allocatedTo).trim() : c === "tenderPurchase" ? r.createdIn !== "App" && !["auto", "manual"].includes(str(r.typeSource)) && !!str(r.tenderPurchase).trim() : c === "lostStillScope" && r.lostStillScope === "Awarded"),
        refresh: ["allocatedTo", "reverseAuction", "lostStillScope", "tenderPurchase", "status", "contactNo"],
        save: async (docket, field, value) => {
          const r = await editEnquiry(docket, field, value === clear || value === "" ? null : value);
          return r.success ? null : (r.error ?? "Could not save the change.");
        },
      }}
    />
    </DocketWindow></GtpCompareContext>
  );
}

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

/* ------------------------- Item lines under a docket ------------------------ */
// Puja, 15-Dec-26: the Smartsheet item list is a collapsible row under its docket in the Enquiries list. During the parallel
// run each line also shows the item Smartsheet proposed for the same line, and whether the two agree (table tq-item-compare).
type ItemLine = { id: string; partyItemName: string | null; appItem: string | null; smartsheetItem: string | null; match: string | null; qty: number | null; unit: string | null; stdLength: string | null; howProposed: string | null; whyDifferent: string | null; priceExGst: number | null };
type DocLine = { id: string; gtpRecordId?: string | null; docket?: string; gtpRequired: string; csdRequired: string; ddRequired: string; gtpStatus: string | null; gtpNote: string | null; csdStatus: string | null; csdDocId?: string | null; preGtp?: string | null; preGtpNote?: string | null; preGtpFileId?: string | null; ddStatus: string | null; ddDocId?: string | null; sunilDocket: string | null; sunilFile: string | null; sunilFileId: string | null; sunilFiles?: string | null;
  saved?: { CSD?: SavedDrawing; DD?: SavedDrawing; standard?: { code: string; url: string }; typeTest?: { certNo: string; lab: string; till: string; tests: string[] | null; url: string | null } }; gtpDiff: string | null; csdFile: string | null; csdFileId: string | null; ddFile: string | null; ddFileId: string | null };
// The cells look and work as the former GTP page's (user, 16-Dec-26): its badges, small buttons with icons, progress and windows.
const DOC_STATUS: Record<string, readonly ["good" | "warning" | "critical" | "neutral", string]> = { GENERATED: ["good", "Draft ready"], GENERATING: ["warning", "Running"], FAILED: ["critical", "Failed"], "NOT BUILT": ["neutral", "Not built"] };
const muted = "text-xs text-ink-2";
const cellBox = "flex flex-col items-start gap-1";
const smallLink = "press inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-ink-2 hover:bg-hover";
const fileLink = "line-clamp-2 wrap-break-word text-xs font-medium text-accent-ink hover:underline";
const DOCS = [["GTP", "gtpRequired", "gtpStatus", "GTP"], ["CSD", "csdRequired", "csdStatus", "CSD"], ["DD", "ddRequired", "ddStatus", "Drum drawing"]] as const;

type DocPart = "auto" | "dims" | "plain" | "real" | "compare";
/** A saved drawing that fits the line (lib/tender/drawing-library.ts): `exact` = its dimensions match too. */
type SavedDrawing = { id: string; exact: boolean; docket: string; withUrl: string | null; withoutUrl: string | null };
const Open = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className={smallLink}><ExternalLink className="size-3.5" aria-hidden />{children}</a>;

// The document just made, shown at once in every column of its group without waiting for the list to reload (Puja, 16-Dec-26: "no link found").
/** A pre-approved GTP of the Pre-approved GTP sheet; what is not a web address there is shown by name only. */
const PreLink = ({ href, name }: { href: string; name: string }) => isWebLink(href.trim())
  ? <a href={href.trim()} target="_blank" rel="noopener noreferrer" title={name} onClick={(e) => e.stopPropagation()} className={fileLink}>{name}</a>
  : <span className={muted}>{name} (no link in the sheet)</span>;
type Made = { id: string; status: string; recordId?: string; message?: string; /** Part of a whole docket's run: the docket's row follows its progress. */ byDocket?: boolean };
type GtpRun = { status: "running" | "done" | "failed"; step: string | null; message: string | null; counts: { items?: number; filled?: number; flagged?: number; missing?: number } | null };
const madeDocs = new Map<string, Made>();
const madeListeners = new Set<() => void>();
const onMade = (f: () => void) => (madeListeners.add(f), () => void madeListeners.delete(f));
const setMade = (key: string, m: Made) => { madeDocs.set(key, m); madeListeners.forEach((f) => f()); };
/** One line's GTP, CSD or drum drawing, in three columns (user, 16-Dec-26): the AI document, the real one, the comparison. A button only where the document is required; the click makes it (Puja, 15-Dec-26). */
function useGtpProgress(recordId: string | null | undefined, running: boolean, done: (run: GtpRun) => void) {
  const [run, setRun] = useState<GtpRun | null>(null);
  const finish = useEffectEvent(done);
  // While a run is in progress, ask for its progress every few seconds.
  useEffect(() => {
    if (!recordId || !running) return;
    let live = true;
    const ask = async () => {
      const res = await fetch(`/api/gtp/auto?recordId=${encodeURIComponent(recordId)}`).catch(() => null);
      const next: GtpRun | null = res?.ok ? ((await res.json().catch(() => null))?.run ?? null) : null;
      if (!live || !next) return;
      setRun(next);
      if (next.status !== "running") finish(next);
    };
    void ask();
    const timer = setInterval(ask, 4000);
    return () => { live = false; clearInterval(timer); };
  }, [recordId, running]);
  return run;
}
const RunCounts = ({ c }: { c: GtpRun["counts"] | undefined }) => c ? <span className={muted}>{c.items} {c.items === 1 ? "item" : "items"} · {c.filled} filled · {c.flagged} flagged · {c.missing} blank</span> : null;

/** A docket row's newest GTP: what this page just started, else what the list says. */
function useDocketGtp(r: Row) {
  const key = `${str(r.docketNumber)}:gtp`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  return { key, status: made?.status ?? (str(r.autoGtpStatus) || null), recordId: made?.recordId ?? str(r.autoGtpRecord), message: made ? made.message : str(r.autoGtpMessage) };
}

/** Generate on the docket's own row: the GTP of every line that needs one, in one run (user, 16-Dec-26). The button
 *  is there whether or not a GTP is required: that is a separate decision (user, 17-Dec-26). */
function DocketGtp({ r }: { r: Row }) {
  const docket = str(r.docketNumber);
  const { key, status, recordId, message } = useDocketGtp(r);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<string[]>([]);
  const running = status === "GENERATING", required = /(^|; )Required/.test(str(r.lineGtp));
  const run = useGtpProgress(recordId, running, (x) => {
    const end = { id: "", recordId, status: x.status === "done" ? "GENERATED" : "FAILED", message: x.message ?? undefined };
    for (const k of [key, ...items.map((id) => `${id}:GTP`)]) setMade(k, end);
  });
  const make = () => start(async () => {
    setError(null);
    const res = await fetch("/api/enquiry/item-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docket }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string; recordId?: string; itemIds?: string[] } | null;
    if (!res?.ok || !j?.recordId) { setError(j?.error ?? "The GTP could not be started. Try again."); return; }
    setItems(j.itemIds ?? []);
    for (const id of j.itemIds ?? []) setMade(`${id}:GTP`, { id: "", status: "GENERATING", recordId: j.recordId, byDocket: true });
    setMade(key, { id: "", status: "GENERATING", recordId: j.recordId });
  });
  const [tone, word] = (status && DOC_STATUS[status]) || (required ? (["accent", "Required"] as const) : (["neutral", "Not required"] as const));
  const view = `/api/enquiry/gtp-view?record=${encodeURIComponent(recordId)}`;
  return (
    <div className={cellBox}>
      <Badge tone={tone}>{word}</Badge>
      {status && !required && <span className={muted}>GTP not required</span>}
      <span className="flex flex-wrap items-center gap-1">
        <SmallButton size="sm" disabled={busy || running} aria-busy={busy} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={make}>
          {running ? "Running..." : busy ? "Working..." : status ? "Generate again" : "Generate"}<span className="sr-only"> the GTP of {docket}</span>
        </SmallButton>
        {status === "GENERATED" && recordId && (
          <>
            <a href={view} target="_blank" rel="noopener noreferrer" className={smallLink}><Eye className="size-3.5" aria-hidden />View</a>
            <DownloadButton link className={smallLink} href={`${view}&format=pdf`} name="GTP.pdf"><Download className="size-3.5" aria-hidden />PDF</DownloadButton>
          </>
        )}
      </span>
      {running && <span className={muted}>{run?.step ?? "Working"}</span>}
      {status === "GENERATED" && <RunCounts c={run?.counts} />}
      {status === "GENERATED" && recordId && <GtpManagerBox recordId={recordId} />}
      {status === "GENERATED" && message?.startsWith("No new document") && <span className={muted}>{message}</span>}
      {(error || (status === "FAILED" && message)) && <span role="alert" className="line-clamp-3 text-xs text-bad" title={error ?? message}>{error ?? message}</span>}
    </div>
  );
}

type GtpManagerReply = { error?: string; stage?: "TOKEN" | "RELEASED" | "SENT BACK" | "EXECUTIVE"; note?: string; added?: string;
  token?: { id: string; note: string | null; questions: { key: string; question: string; why: string; choices?: string[]; prompt?: string }[] }; checks?: { id: string; check: string; pass: boolean | null; note: string }[] };

/** The GTP Manager on a docket's GTP (Deepak, 22-Dec-26; lib/gtp/manager.ts): asks the GTP type and every value without a source in
 *  one token, has the GTP Executive (AUTO GTP) make the draft when there is none, then checks it against its checklist. */
/** AI Research Manager (Deepak, 23-Dec-26): the prompt is only written here; a person runs it in an outside AI tool. */
function ResearchPrompt({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-ink-2">AI research prompt</summary>
      <p className="text-ink-3">{RESEARCH_USE}</p>
      <textarea readOnly className={cn(FIELD, "h-28 w-full font-mono text-xs")} value={prompt} />
      <SmallButton size="sm" type="button" onClick={() => void navigator.clipboard.writeText(prompt).then(() => setCopied(true))}>{copied ? "Copied" : "Copy prompt"}</SmallButton>
    </details>
  );
}

function GtpManagerBox({ recordId }: { recordId: string }) {
  const [reply, setReply] = useState<GtpManagerReply | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mistake, setMistake] = useState("");
  const [busy, start] = useTransition();
  const post = (body: unknown) => fetch("/api/gtp/manager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({ error: "No answer from the GTP Manager" })) as Promise<GtpManagerReply>).catch(() => ({ error: "No answer from the GTP Manager" }));
  const ask = () => start(async () => {
    const values = Object.fromEntries(Object.entries(answers).filter(([k, v]) => k.startsWith("values.") && v.trim()).map(([k, v]) => [k.slice(7), v]));
    const standards = Object.entries(answers).filter(([k, v]) => k.startsWith("standards.") && v).map(([k]) => k.slice(10));
    setReply(await post({ recordId, answers: { type: answers.type || undefined, values, standards } }));
  });
  const addMistake = () => start(async () => {
    const r = await post({ mistake, token: reply?.token?.id });
    if (!r.error) setMistake("");
    setReply((m) => ({ ...(m ?? {}), added: r.error ?? `Added to the checklist: ${mistake}` }));
  });
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-ink-2">GTP Manager</summary>
      <div className="mt-1 space-y-1">
        <SmallButton size="sm" type="button" disabled={busy} onClick={ask}>{busy ? "Working..." : "Ask GTP Manager"}</SmallButton>
        {reply?.error && <p role="alert" className="text-bad">{reply.error}</p>}
        {reply?.note && <p role="status" className={muted}>{reply.note}</p>}
        {reply?.stage === "TOKEN" && reply.token && (
          <div role="status" className="space-y-1">
            <p className="font-medium text-ink">Clarification token {reply.token.id}: answer these so the GTP can be checked</p>
            {reply.token.questions.map((q) => (
              <label key={q.key} className="grid gap-0.5 text-ink-2">{q.question} <span className={muted}>({q.why})</span>
                {q.choices ? (
                  <select className={cn(FIELD, "h-7")} defaultValue="" onChange={(e) => setAnswers((a) => ({ ...a, [q.key]: e.target.value }))}>
                    <option value="">Not answered</option>{q.choices.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                ) : <input className={cn(FIELD, "h-7")} onChange={(e) => setAnswers((a) => ({ ...a, [q.key]: e.target.value }))} />}
                {q.prompt && <ResearchPrompt prompt={q.prompt} />}
              </label>
            ))}
          </div>
        )}
        {reply?.checks && (
          <ul role="status" className="space-y-0.5">
            <li className={reply.stage === "RELEASED" ? "font-medium text-ink" : "font-medium text-bad"}>{reply.stage === "RELEASED" ? "Released" : "Sent back to the GTP Executive"}</li>
            {reply.checks.map((c) => (
              <li key={c.id} className="flex gap-1"><Badge tone={c.pass === true ? "good" : c.pass === false ? "critical" : "neutral"}>{c.pass === true ? "Pass" : c.pass === false ? "Fail" : "To check"}</Badge>
                <span className="text-ink-2">{c.check}{c.note ? `: ${c.note}` : ""}</span></li>
            ))}
          </ul>
        )}
        {reply?.token && (
          <span className="flex gap-1">
            <input className={cn(FIELD, "h-7")} value={mistake} onChange={(e) => setMistake(e.target.value)} placeholder="Mistake found: added to the checklist" aria-label="Mistake found" />
            <SmallButton size="sm" type="button" disabled={busy || !mistake.trim()} onClick={addMistake}>Add</SmallButton>
          </span>
        )}
        {reply?.added && <p role="status" className={muted}>{reply.added}</p>}
      </div>
    </details>
  );
}

/** Generate on the docket's own row for the CSD and the drum drawing: every line that needs one, or every line (user, 17-Dec-26). */
function DocketDrawing({ r, kind, label, required }: { r: Row; kind: "CSD" | "DD"; label: string; required: boolean }) {
  const docket = str(r.docketNumber), key = `${docket}:${kind}`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const done = !!made || (kind === "CSD" && str(r.csdDims) === "Generated");
  const make = () => start(async () => {
    setError(null);
    const res = await fetch("/api/enquiry/item-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docket, kind }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string; note?: string; lines?: { itemId: string; status: string; documentId: string; note: string }[] } | null;
    if (!res?.ok || !j?.lines) { setError(j?.error ?? `The ${label} could not be drawn. Try again.`); return; }
    for (const l of j.lines) setMade(`${l.itemId}:${kind}`, { id: l.documentId, status: l.status, message: l.status === "FAILED" ? l.note : undefined });
    setMade(key, { id: "", status: j.lines.some((l) => l.status === "GENERATED") ? "GENERATED" : "FAILED", message: j.note });
  });
  const [tone, word] = (made && DOC_STATUS[made.status]) || (done ? DOC_STATUS.GENERATED : null) || (required ? (["accent", "Required"] as const) : (["neutral", "Not required"] as const));
  return (
    <div className={cellBox}>
      <Badge tone={tone}>{word}</Badge>
      <span><SmallButton size="sm" disabled={busy} aria-busy={busy} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={make}>
        {busy ? "Working..." : done ? "Generate again" : "Generate"}<span className="sr-only"> the {label} of {docket}</span>
      </SmallButton></span>
      {made?.message && <span className={muted}>{made.message}. Open the docket&apos;s lines to see them.</span>}
      {error && <span role="alert" className="text-xs text-bad">{error}</span>}
    </div>
  );
}

/** A docket's comparison made or read since the list loaded: its row and its lines show it at once. The same words as tq-item-docs "gtpDiff". */
const useCompared = (docket: string) => useSyncExternalStore(onMade, () => madeDocs.get(`${docket}:compare`), () => undefined)?.message;
const setCompared = (docket: string, message: string) => setMade(`${docket}:compare`, { id: "", status: "Compared", message });
const compareWords = (s: Summary) => [`Match ${s.counts?.Match ?? 0} of ${s.rows ?? 0} rows`, ...(s.reasons ?? []).map((x) => `${x.reason} (${x.count})`)].join("; ");

/** Compare on the docket's own row: its AUTO GTP with its own Real GTP. The pre-approved GTPs differ per item, so those compare on the lines. */
function DocketCompare({ r }: { r: Row }) {
  const { status, recordId } = useDocketGtp(r);
  const compare = useContext(GtpCompareContext);
  const files = r.realGtpFiles ? (JSON.parse(str(r.realGtpFiles)) as { id: string; name: string }[]) : [];
  const docket = str(r.docketNumber), word = useCompared(docket) ? "Compared" : str(r.compareGtp);
  const onItems = Number(r.gtpItemsPre ?? 0), ready = Number(r.gtpItemsReady ?? 0);
  return (
    <div className={cellBox}>
      {status === "GENERATED" && recordId && compare && files.length > 0 && <CompareSheet recordId={recordId} docket={docket} files={files} mayWrite={compare.mayWrite} table={compare.table} auto={compare.auto} onCompared={(s) => setCompared(docket, compareWords(s))} />}
      {onItems > 0 && word === "Not compared"
        ? <span className={muted}>{ready ? `${ready} of ${onItems} ${onItems === 1 ? "item" : "items"} ready to compare` : status === "GENERATED" ? "Open the docket to compare its items" : "Generate the AI GTP of the items to compare"}</span>
        : <DocWord word={word} />}
    </div>
  );
}

function DocCell({ d, kind, part }: { d: DocLine | undefined; kind: (typeof DOCS)[number]; part: DocPart }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const madeKey = `${d?.id}:${kind[0]}`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(madeKey), () => undefined);
  const compare = useContext(GtpCompareContext);
  const compared = useCompared(d?.docket ?? "");
  const [k, req, st, label] = kind;
  const status = made?.status ?? d?.[st];
  const recordId = made?.recordId ?? d?.gtpRecordId;
  const run = useGtpProgress(recordId, k === "GTP" && part === "auto" && status === "GENERATING" && !made?.byDocket, (x) => setMade(madeKey, { id: made?.id ?? "", recordId: recordId!, status: x.status === "done" ? "GENERATED" : "FAILED", message: x.message ?? undefined }));
  if (!d) return null;
  // a real document is linked whether or not one is required on the line (Puja, 16-Dec-26)
  const hasReal = k === "GTP" ? d.sunilFileId || d.preGtp : k === "CSD" ? d.csdFileId || d.saved?.standard : d.ddFileId;
  // every document can be made on every line: required or not is a separate decision (user, 17-Dec-26)
  const required = d[req] === "Required", gtpMade = part === "auto" || (k !== "GTP" && status === "GENERATED") || (k === "GTP" && (part === "compare" && (hasReal || status === "GENERATED")));
  if (!required && !(part === "real" && hasReal) && !gtpMade) return null;
  const make = (inputs?: Record<string, string>) => start(async () => {
    const r = await fetch("/api/enquiry/item-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: d.id, kind: k, inputs }) });
    const j = (await r.json().catch(() => ({}))) as { note?: string; error?: string; documentId?: string; status?: string; recordId?: string };
    const failed = j.status === "FAILED";
    setMsg(failed ? null : j.error ?? j.note ?? null);
    if (j.documentId && j.status) setMade(madeKey, { id: j.documentId, status: j.status, recordId: j.recordId, message: failed ? j.note : undefined });
  });
  // AI document (made only on a click), the existing document, and the differences (Puja, 15-Dec-26)
  const existing = k === "GTP" ? (d.sunilFileId ? { href: `/api/gtp/real?id=${encodeURIComponent(d.sunilFileId)}`, name: d.sunilFile ?? "Sunilji's GTP" } : null)
    // the docket's own CSD, else Laser's standard CSD of the item (user, 17-Dec-26)
    : k === "CSD" ? (d.csdFileId ? { href: `/api/enquiry/attachment?id=${d.csdFileId}&preview=1`, name: d.csdFile ?? "CSD" } : d.saved?.standard ? { href: d.saved.standard.url, name: `Standard CSD ${d.saved.standard.code}` } : null)
    : d.ddFileId ? { href: `/api/enquiry/attachment?id=${d.ddFileId}&preview=1`, name: d.ddFile ?? "Drum drawing" } : null;
  // the same utility's pre-approved GTP (Puja, 16-Dec-26), shown and compared beside the docket's own (user, 17-Dec-26)
  const pre = k === "GTP" && d.preGtp ? { href: d.preGtp, name: d.preGtpNote ?? "Pre-approved GTP" } : null;
  const diff = k === "GTP"
    ? (recordId ? compared : null) ?? d.gtpDiff ?? (status !== "GENERATED" ? "Generate the AI GTP to compare" : pre && !existing ? "Not compared yet with the pre-approved GTP of this utility" : !existing ? (d.preGtpNote ?? "No existing or pre-approved GTP of this utility to compare with") : "Not compared yet")
    : k === "CSD" ? (!existing ? "No real CSD to compare with" : status === "GENERATED" ? "Both available: open them side by side" : "Generate the AI CSD to compare")
    : !existing ? `No real ${label.toLowerCase()} to compare with` : status === "GENERATED" ? "Both available: open them side by side" : `Generate the AI ${label.toLowerCase()} to compare`;
  // every Real GTP of the docket, whatever its item: they are matched by docket number and utility only (user, 17-Dec-26)
  const ownGtps = k === "GTP" && d.sunilFiles ? (JSON.parse(d.sunilFiles) as { id: string; name: string }[]) : [];
  const realFiles = [...ownGtps, ...(pre && d.preGtpFileId && !ownGtps.some((f) => f.id === d.preGtpFileId) ? [{ id: d.preGtpFileId, name: pre.name }] : [])];
  const view = `/api/enquiry/gtp-view?record=${encodeURIComponent(recordId ?? "")}`;
  // The CSD or drum drawing to show: the line's own, else the saved one that fits it (user, 16-Dec-26).
  const ownId = status === "GENERATED" ? made?.id ?? (k === "CSD" ? d.csdDocId : d.ddDocId) : null;
  const saved = k === "GTP" ? undefined : d.saved?.[k];
  const drawing = (format: "" | "&format=pictorial") => {
    const plain = format !== "", src = ownId ? `doc=${ownId}` : saved && (saved.exact || plain) ? `saved=${saved.id}` : null;
    if (!src) return null;
    const drive = saved && (saved.exact || (plain && !ownId)) ? (plain ? saved.withoutUrl : saved.withUrl) : null;
    const href = `/api/enquiry/csd?${src}${format}`;
    return (
      <div className={cellBox}>
        {!ownId && <Badge tone="accent">Saved from {saved!.docket}</Badge>}
        <span className="flex flex-wrap items-center gap-1">
          <a href={href} target="_blank" rel="noopener noreferrer" className={smallLink}><Eye className="size-3.5" aria-hidden />Open</a>
          <DownloadButton link className={smallLink} href={`${href}&pdf=1`} name={k === "CSD" ? "CSD.pdf" : "Drum drawing.pdf"}><Download className="size-3.5" aria-hidden />PDF</DownloadButton>
          {drive && <Open href={drive}>Drive</Open>}
        </span>
      </div>
    );
  };
  if (part === "dims") return drawing("") ?? <span className={muted}>{saved ? "The saved CSD has other dimensions" : "No saved CSD of this item or specification"}</span>;
  if (part === "plain") {
    return drawing("&format=pictorial") ?? <span className={muted}>No saved CSD of this item or specification</span>;
  }
  if (part === "real") {
    return (
      <div className={cellBox}>
        {ownGtps.length > 0 && (
          <div className="grid max-h-24 justify-items-start gap-1 overflow-y-auto">
            {ownGtps.map((f) => <a key={f.id} href={`/api/gtp/real?id=${encodeURIComponent(f.id)}`} target="_blank" rel="noopener noreferrer" title={f.name} className={fileLink}>{f.name}</a>)}
          </div>
        )}
        {k !== "GTP" && existing && <a href={existing.href} target="_blank" rel="noopener noreferrer" title={existing.name} className={fileLink}>{existing.name}</a>}
        {pre && <PreLink {...pre} />}
        {!existing && !pre && <span className={muted}>{k === "GTP" && d.preGtpNote ? d.preGtpNote : "None found"}</span>}
        {k === "CSD" && d.csdFileId && d.saved?.standard && <a href={d.saved.standard.url} target="_blank" rel="noopener noreferrer" className={fileLink}>Standard CSD {d.saved.standard.code}</a>}
        {/* the Real GTP beside the AUTO GTP; the window reads only the GTP sheet's own files */}
        {k === "GTP" && compare && (existing || (status === "GENERATED" && recordId)) && (
          <PreviewSheet recordId={recordId ?? ""} docket={d.docket ?? ""} files={ownGtps} hasDraft={status === "GENERATED" && !!recordId} auto={compare.auto} />
        )}
      </div>
    );
  }
  if (part === "compare")
    return (
      <div className={cellBox}>
        {k === "GTP" && status === "GENERATED" && recordId && compare && realFiles.length > 0 &&
          <CompareSheet recordId={recordId} docket={d.docket ?? ""} files={realFiles} mayWrite={compare.mayWrite} table={compare.table} auto={compare.auto} onCompared={(s) => setCompared(d.docket ?? "", compareWords(s))} />}
        <span className={`${muted} whitespace-pre-line wrap-break-word`}>{diff}</span>
      </div>
    );
  const [tone, word] = (status && DOC_STATUS[status]) || (["neutral", required ? "Not run" : "Not required"] as const);
  const running = status === "GENERATING", c = run?.counts;
  const failure = status === "FAILED" ? made?.message ?? (k === "GTP" ? d.gtpNote : null) : null;
  return (
    <div className={cellBox}>
      <Badge tone={tone}>{word}</Badge>
      {status && !required && <span className={muted}>{label} not required</span>}
      <span className="flex flex-wrap items-center gap-1">
        <SmallButton size="sm" disabled={busy || running} aria-busy={busy} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={() => make()}>
          {running ? "Running..." : busy ? "Working..." : status && status !== "NOT BUILT" ? "Generate again" : "Generate"}
        </SmallButton>
        {k === "GTP" && status === "GENERATED" && recordId && (
          <>
            <a href={view} target="_blank" rel="noopener noreferrer" className={smallLink}><Eye className="size-3.5" aria-hidden />View</a>
            <DownloadButton link className={smallLink} href={`${view}&format=pdf`} name="GTP.pdf"><Download className="size-3.5" aria-hidden />PDF</DownloadButton>
            <SettingsSheet size="sm" icon={<Mail className="size-3.5" aria-hidden />} label="Mail" title={`Final GTP mail – ${d.docket ?? ""}`}><FinalGtpMail docket={d.docket ?? ""} recordId={recordId} /></SettingsSheet>
          </>
        )}
        {k === "CSD" && <SettingsSheet size="sm" icon={<Ruler className="size-3.5" aria-hidden />} label="Fields" title={`CSD fields – ${d.docket ?? ""}`}><CsdFields itemId={d.id} busy={busy} onDraw={(inputs) => make(inputs)} note={msg} onManaged={(id, note) => { setMsg(note); setMade(madeKey, { id, status: "GENERATED" }); }} /></SettingsSheet>}
      </span>
      {running && <span className={muted}>{run?.step ?? "Working"}</span>}
      {failure && <span className="line-clamp-3 text-xs text-bad" title={failure}>{failure}</span>}
      {status === "GENERATED" && <RunCounts c={c} />}
      {k === "GTP" && status === "GENERATED" && (made ? made.message : d.gtpNote)?.startsWith("No new document") && <span className={muted}>{made ? made.message : d.gtpNote}</span>}
      {k === "CSD" && !ownId && saved && <span className={muted}>{saved.exact ? "A saved CSD is selected: same item or specification, same dimensions." : "A saved CSD without dimensions is selected: the dimensions do not match."}</span>}
      {k === "DD" && drawing("")}
      {msg && !running && status !== "GENERATED" && !failure && <span className={muted}>{msg}</span>}
      {msg && k !== "GTP" && status === "GENERATED" && <span className={muted}>{msg}</span>}
    </div>
  );
}

/** The list's column of each document's part (lib/tables/defs-tender.ts tq-enquiries). */
const DOC_KEYS: Record<(typeof DOCS)[number][0], { auto: string; real: string; compare: string; dims?: string; plain?: string }> = {
  GTP: { auto: "lineGtp", real: "realGtp", compare: "compareGtp" },
  CSD: { auto: "lineCsd", dims: "csdDims", plain: "csdPlain", real: "realCsd", compare: "compareCsd" },
  DD: { auto: "lineDd", real: "realDd", compare: "compareDd" },
};

type CsdField = { value: string; source: string; ref?: string };
const CSD_LABELS: [string, string][] = [["cores", "No. of cores"], ["size", "Conductor size (sq mm)"], ["conductor", "Conductor material"], ["conductorDia", "Conductor diameter (mm)"],
  ["condScreen", "Conductor screen (mm)"], ["insulation", "Insulation material"], ["insThk", "Insulation thickness (mm)"], ["insScreen", "Insulation screen (mm)"],
  ["metalScreen", "Metallic screen"], ["innerThk", "Inner sheath (mm)"], ["armour", "Armour"], ["outerThk", "Outer sheath (mm)"], ["outerMaterial", "Outer sheath material"], ["outerColour", "Outer sheath colour (as the GTP)"],
  ["kv", "Voltage grade"], ["standard", "Standard"]];
/**
 * The CSD's fields (Puja, 15-Dec-26): filled from the ERP name, the IS table (HT XLPE) or a calculation, each with its source; a person
 * types what the tender / GTP gives, and Draw makes the drawing from them. Blank thicknesses are not guessed.
 */
function CsdFields({ itemId, busy, onDraw, note, onManaged }: { itemId: string; busy: boolean; onDraw: (inputs: Record<string, string>) => void; note: string | null; onManaged: (documentId: string, note: string) => void }) {
  const [spec, setSpec] = useState<Record<string, CsdField> | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Record<string, string>>({});
  const [mgr, setMgr] = useState<CsdManagerReply | null>(null);
  const [asking, startAsk] = useTransition();
  const [mistake, setMistake] = useState("");
  const values = () => ({ ...Object.fromEntries(Object.entries(spec ?? {}).filter(([, f]) => f.source === "ENTERED").map(([k, f]) => [k, f.value])), ...typed });
  // the CSD Manager (Deepak, 22-Dec-26): asks every open point first in one token, then has the CSD Executive draw, then checks it
  const askManager = () => startAsk(async () => {
    const r = await fetch("/api/enquiry/csd-manager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: itemId, answers: { ...ask, values: values() } }) });
    const j = (await r.json().catch(() => ({ error: "No answer from the CSD Manager" }))) as CsdManagerReply;
    setMgr(j);
    if (j.documentId && j.token) onManaged(j.documentId, j.token.note ?? "");
  });
  const addMistake = () => startAsk(async () => {
    const r = await fetch("/api/enquiry/csd-manager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mistake, token: mgr?.token?.id }) });
    if (r.ok) setMistake("");
    setMgr((m) => (m ? { ...m, added: r.ok ? `Added to the checklist: ${mistake}` : "Could not add" } : m));
  });
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/enquiry/csd?item=${itemId}`, { signal: stop.signal }).then((r) => r.json()).then(setSpec).catch(() => stop.signal.aborted || setSpec({}));
    return () => stop.abort();
  }, [itemId]);
  if (!spec) return <p className="text-sm text-ink-2">Loading the fields</p>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onDraw({ ...Object.fromEntries(Object.entries(spec).filter(([, f]) => f.source === "ENTERED").map(([k, f]) => [k, f.value])), ...typed }); }}>
      <p className="text-sm text-ink-2">Type what the tender or GTP gives. A field left empty keeps the value shown in it.</p>
      <div className="grid gap-2">
        {CSD_LABELS.map(([k, label]) => (
          <label key={k} className="grid grid-cols-[11rem_1fr] items-center gap-2 text-sm text-ink-2">
            {label}
            <input className={cn(FIELD, "h-8")} defaultValue={spec[k]?.source === "ENTERED" ? spec[k].value : ""} placeholder={spec[k]?.value ? `${spec[k].value} (${spec[k].source})` : "to be filled"}
              onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <SmallButton type="submit" variant="primary" disabled={busy}>{busy ? "Drawing..." : "Draw CSD"}</SmallButton>
        {note && <span role="status" className={muted}>{note}</span>}
      </div>
      <fieldset className="space-y-2 border-t border-line pt-3">
        <legend className="text-sm font-medium text-ink">CSD Manager</legend>
        <p className="text-sm text-ink-2">The Manager asks every open point first, then has the CSD Executive draw, then checks the drawing against its checklist.</p>
        <label className="grid grid-cols-[11rem_1fr] items-center gap-2 text-sm text-ink-2">Drawing number
          <input className={cn(FIELD, "h-8")} onChange={(e) => setAsk((a) => ({ ...a, drgNo: e.target.value }))} placeholder="as asked" /></label>
        {([["colour", "Colour", ["Colour", "Black and white"]], ["dimensions", "Dimensions", ["With dimensions", "Without dimensions"]], ["copy", "Copy", ["Party copy", "Internal copy"]], ["fillerType", "Filler", ["Solid", "Hollow"]]] as const).map(([k, l, opts]) => (
          <label key={k} className="grid grid-cols-[11rem_1fr] items-center gap-2 text-sm text-ink-2">{l}
            <select className={cn(FIELD, "h-8")} defaultValue="" onChange={(e) => setAsk((a) => ({ ...a, [k]: e.target.value }))}>
              <option value="">Not answered</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}
            </select></label>
        ))}
        <SmallButton type="button" disabled={asking || busy} onClick={askManager}>{asking ? "Working..." : "Ask CSD Manager"}</SmallButton>
        {mgr?.error && <p role="status" className="text-sm text-bad">{mgr.error}</p>}
        {mgr?.stage === "TOKEN" && mgr.token && (
          <div role="status" className="space-y-1 text-sm">
            <p className="font-medium text-ink">Clarification token {mgr.token.id}: answer these so the CSD can be made</p>
            <ul className="list-disc space-y-0.5 pl-5 text-ink-2">{mgr.token.questions.map((q) => <li key={q.key}>{q.question} <span className={muted}>({q.why})</span></li>)}</ul>
          </div>
        )}
        {mgr?.checks && (
          <div role="status" className="space-y-1 text-sm">
            <p className={mgr.stage === "RELEASED" ? "font-medium text-ink" : "font-medium text-bad"}>{mgr.stage === "RELEASED" ? "Released" : "Sent back to the CSD Executive"}</p>
            <ul className="space-y-0.5">{mgr.checks.map((c) => (
              <li key={c.id} className="flex gap-2"><Badge tone={c.pass === true ? "good" : c.pass === false ? "critical" : "neutral"}>{c.pass === true ? "Pass" : c.pass === false ? "Fail" : "To check"}</Badge><span className="text-ink-2">{c.check}{c.note ? `: ${c.note}` : ""}</span></li>
            ))}</ul>
          </div>
        )}
        {mgr?.token && (
          <label className="grid grid-cols-[11rem_1fr_auto] items-center gap-2 text-sm text-ink-2">Mistake found
            <input className={cn(FIELD, "h-8")} value={mistake} onChange={(e) => setMistake(e.target.value)} placeholder="added to the Manager's checklist" />
            <SmallButton type="button" disabled={asking || !mistake.trim()} onClick={addMistake}>Add</SmallButton></label>
        )}
        {mgr?.added && <p role="status" className={muted}>{mgr.added}</p>}
      </fieldset>
    </form>
  );
}
type CsdManagerReply = { error?: string; stage?: "TOKEN" | "RELEASED" | "SENT BACK"; documentId?: string; added?: string;
  token?: { id: string; note: string | null; questions: { key: string; question: string; why: string }[] }; checks?: { id: string; check: string; pass: boolean | null; note: string }[] };

type GtpMailDraft = { docket: string; to: string[]; cc: string[]; subject: string; body: string; attachmentName: string; note: string; runId: string | null; sent: SentMail | null };
type SentMail = { to: string; at: string; confirmed: boolean; current: boolean };
/**
 * The final GTP mail as the technical team sends it (Puja, 15-Dec-26): one PDF attachment named "GTP - <docket> - <items>.pdf",
 * a short body, the standard CC list, and the reviewer's instructions to modify. Drafted and editable here; Send stays off until the
 * mail has an address. It goes through n8n (user, 17-Dec-26), and a GTP already mailed asks for "Send again".
 */
function FinalGtpMail({ docket, recordId }: { docket: string; recordId: string }) {
  const [notes, setNotes] = useState("");
  const [mail, setMail] = useState<GtpMailDraft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [drafted, setDrafted] = useState(""); // the instructions the shown message holds: Send waits while they differ
  const mayWrite = useContext(GtpCompareContext)?.mayWrite;
  const load = useCallback(async (instructions: string) => {
    setErr(null);
    const r = await fetch(`/api/enquiry/gtp-mail?docket=${encodeURIComponent(docket)}&record=${encodeURIComponent(recordId)}&instructions=${encodeURIComponent(instructions)}`).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j) setErr(j?.error ?? "Could not draft the mail"); else { setMail((m) => (m ? { ...j, to: m.to, cc: m.cc } : j)); setDrafted(instructions); }
  }, [docket, recordId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the draft is read as the window opens
  useEffect(() => { void load(""); }, [load]);
  const [busy, start] = useTransition();
  const pdf = () => start(async () => {
    setErr(null);
    const r = await fetch("/api/gtp/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordId, format: "pdf", source: "auto" }) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error ?? "Could not make the PDF"); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = mail?.attachmentName ?? "GTP.pdf"; a.click();
    URL.revokeObjectURL(url);
  });
  const send = () => start(async () => {
    if (!mail) return;
    setErr(null);
    const r = await fetch("/api/enquiry/gtp-mail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordId, runId: mail.runId, to: mail.to.join(","), cc: mail.cc.join(","), subject: mail.subject, message: mail.body, attachmentName: mail.attachmentName, again: !!mail.sent?.current }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok && j?.sent) { setMail({ ...mail, sent: j.sent }); setDone(true); }
    else setErr(j?.error ?? "No answer, so the mail may have gone. Check Sent mail before you send it again.");
  });
  const label = "flex flex-col gap-1 text-sm font-medium text-ink-2", field = cn(FIELD, "h-8");
  return (
    <div className="space-y-4">
      <label className={label}>Instructions to modify (go in the mail)
        <textarea className={cn(FIELD, "resize-y py-2")} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== drafted) void load(notes); }} /></label>
      {!mail && !err && <p className="text-sm text-ink-2">Drafting the mail</p>}
      {mail && (
        <>
          <label className={label}>To<input className={field} value={mail.to.join(", ")} onChange={(e) => setMail({ ...mail, to: e.target.value.split(/\s*,\s*/) })} /></label>
          <label className={label}>CC<input className={field} value={mail.cc.join(", ")} onChange={(e) => setMail({ ...mail, cc: e.target.value.split(/\s*,\s*/) })} /></label>
          <label className={label}>Subject<input className={field} value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></label>
          <label className={label}>Message<textarea className={cn(FIELD, "resize-y py-2")} rows={9} value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} /></label>
          <p className={muted}>Attachment: {mail.attachmentName}. {mail.note}</p>
          {mail.sent && <p role="status" className="text-sm text-ink-2">{mail.sent.confirmed ? "Mailed to" : "Not confirmed by n8n, check Sent mail. Addressed to"} {mail.sent.to} on {new Date(mail.sent.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}{mail.sent.current ? "." : ", with an earlier GTP."}</p>}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <SmallButton disabled={busy} onClick={pdf}>{busy ? "Making..." : "Download PDF"}</SmallButton>
        <SmallButton disabled={!mail} onClick={() => mail && navigator.clipboard.writeText(`To: ${mail.to.join(", ")}\nCC: ${mail.cc.join(", ")}\nSubject: ${mail.subject}\n\n${mail.body}`)}>Copy mail</SmallButton>
        <SmallButton disabled={busy || done || notes !== drafted || !mayWrite || !mail?.runId || !mail.to.some((t) => t.trim())} title={mayWrite ? undefined : "Sending needs the GTP right (ask the admin)"} onClick={send}>{busy ? "Working..." : done ? "Sent" : mail?.sent?.current ? "Send again" : "Send"}</SmallButton>
      </div>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}

type PvLine = { id: string; offerBasis: string | null; basisFrom: string | null; pvFormula: string | null; baseDate: string | null; baseDateSource: string | null; pvTerms: string | null; pvIndexRule: string | null; pvCeiling: number | null; baseDateCheck: string | null };
type DocketMail = { threadId: string; mailDate: string | null; status: string | null; from: string | null; subject: string | null; files: string | null };
/** Rows of one table for one docket (its docket column), page 1 of 100: the dropdown's extra parts, empty on failure. */
const docketRows = <T,>(table: string, column: string, docket: string, signal: AbortSignal): Promise<T[]> =>
  fetch(tableUrl(table, { machine: "FLOW", key: "", page: 1, size: 100, sort: null, dir: "asc", filters: { [column]: [docket] }, text: {}, range: {} }), { signal })
    .then((r) => (r.ok ? r.json() : { rows: [] }))
    .then((j: { rows?: T[] }) => j.rows ?? [], () => []);

/** The docket's enquiry mails (tq-enquiry-mails), under its item lines. */
function DocketMails({ mails }: { mails: DocketMail[] }) {
  if (!mails.length) return <p className="text-label text-ink-2">No enquiry mails linked to this docket.</p>;
  return (
    <div role="list" aria-label="Enquiry mails" className="grid gap-1 text-label">
      <p className="font-medium text-ink-2">Enquiry mails</p>
      {mails.map((m) => (
        <div role="listitem" key={m.threadId} className="grid grid-cols-[9rem_minmax(10rem,1fr)_minmax(14rem,2fr)_minmax(10rem,1fr)] gap-3 rounded-sm bg-surface px-2 py-1.5">
          <span className="text-ink-2">{m.mailDate ?? "–"}</span>
          <span>{m.from ?? "–"}</span>
          <span>{m.subject ?? "–"}</span>
          <span className="text-ink-2">{m.files || "No files"}</span>
        </div>
      ))}
    </div>
  );
}

type StatusEntry = { id: string; kind: string; text: string | null; why: string | null; by: string | null; at: string };

/** Status history, newest first, with the AI next step after each status pair (Puja, 15-Dec-26). */
function StatusHistory({ entries }: { entries: StatusEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-ink-2">Status history:</span>
      {entries.slice(0, 12).map((h) => { const status = h.kind.startsWith("Status"), part = h.kind.slice(8, -1); /* "Status (Cable)": a part's own status (lib/tender/part.ts) */ return (
        <span key={h.id} className={status ? "" : "text-accent-ink"}>
          <span className="text-ink-2">{h.at}{h.by && status ? `, ${h.by}` : ""}{part && `, ${part} part`}: </span>
          {status ? (h.text ?? "(cleared)") : <>Next step (AI): {h.text}{h.why && <span className="text-ink-2"> ({h.why})</span>}</>}
        </span>
      ); })}
    </div>
  );
}

type PvRow = PvLine & { item: string | null };

/** A variable docket's PV terms per line (Puja, 15-Dec-26): shown only when a line is VARIABLE; a firm docket shows nothing. */
function DocketPv({ rows }: { rows: PvRow[] }) {
  const variable = rows.filter((p) => p.offerBasis === "VARIABLE");
  if (!variable.length) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-ink-2">Price variation (variable lines):</span>
      {variable.map((p, i) => (
        <span key={p.id}>
          <span className="text-ink-2">{i + 1}. {p.item ?? "Line"}: </span>
          base date <span title={p.baseDateSource ?? undefined}>{p.baseDate ?? <span className="text-warning">not found{p.baseDateCheck ? ` (${p.baseDateCheck})` : ""}</span>}</span>
          {" · "}formula {p.pvFormula ?? "not stated"}
          {(p.pvTerms || p.pvIndexRule) && <> · {[p.pvTerms, p.pvIndexRule].filter(Boolean).join(" / ")}</>}
          {" · "}ceiling {p.pvCeiling != null ? `${p.pvCeiling} %` : "none"}
        </span>
      ))}
    </div>
  );
}

/** A docket's status history, price variation terms and enquiry mails, on its own page (user, 16-Dec-26: nothing under its lines in the list). */
export function DocketHistory({ docket }: { docket: string }) {
  const [history, setHistory] = useState<StatusEntry[]>([]);
  const [mails, setMails] = useState<DocketMail[]>([]);
  const [pv, setPv] = useState<PvRow[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    docketRows<PvRow>("tq-pv-terms", "docket", docket, ac.signal).then(setPv);
    docketRows<StatusEntry>("tq-status-history", "docket", docket, ac.signal).then(setHistory);
    docketRows<DocketMail>("tq-enquiry-mails", "enquiry", docket, ac.signal).then(setMails);
    return () => ac.abort();
  }, [docket]);
  return (
    <div className="grid gap-2 text-label">
      <StatusHistory entries={history} />
      <DocketPv rows={pv} />
      <DocketMails mails={mails} />
    </div>
  );
}

/** An opened docket's item lines as rows in the list's own columns (Puja, 15-Dec-26): each line with its own fields. */
async function loadLines(r: Row): Promise<Row[]> {
  const docket = str(r.docketNumber);
  const ac = new AbortController();
  const [saved, lines, pv, docs] = await Promise.all([
    fetch(`/api/enquiry/item-doc?docket=${encodeURIComponent(docket)}`).then((x) => (x.ok ? x.json() : {})).catch(() => ({})) as Promise<Record<string, DocLine["saved"]>>,
    docketRows<ItemLine>("tq-item-compare", "docket", docket, ac.signal),
    docketRows<PvLine>("tq-pv-terms", "docket", docket, ac.signal),
    docketRows<DocLine>("tq-item-docs", "docket", docket, ac.signal),
  ]);
  const pvBy = new Map(pv.map((x) => [String(x.id), x]));
  const docBy = new Map(docs.map((x) => [String(x.id), { ...x, saved: saved[String(x.id)] }]));
  for (const x of docs) for (const [k] of DOCS) madeDocs.delete(`${x.id}:${k}`); // these rows are read fresh
  const diff = docs.find((x) => x.gtpDiff)?.gtpDiff;
  if (diff) setCompared(docket, diff); // the docket's row may be older than its lines
  return lines.map((l): Row => {
    const p = pvBy.get(String(l.id));
    const d = docBy.get(String(l.id));
    return {
      __child: true, __doc: d as unknown as Row[string],
      docketNumber: docket,
      linePartyItem: l.partyItemName, lineQty: l.qty == null ? null : `${l.qty} ${l.unit ?? ""}`.trim(),
      lineErpItem: l.appItem ? `${l.appItem}${l.howProposed?.startsWith("auto:") ? " (auto)" : ""}` : null, lineStdLength: l.stdLength,
      lineOfferBasis: p?.offerBasis ?? null,
      linePrice: l.priceExGst == null ? null : l.priceExGst.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
      lineGtp: d?.gtpStatus ?? d?.gtpRequired ?? null, lineCsd: d?.csdStatus ?? d?.csdRequired ?? null, lineDd: d?.ddStatus ?? d?.ddRequired ?? null,
      typeTest: d?.saved?.typeTest ? "shown" : null,
      // the phone cards show a field only when it has a value; the cells draw the rest from __doc
      ...Object.fromEntries(DOCS.flatMap(([k, req]) => (d?.[req] === "Required" ? Object.values(DOC_KEYS[k]).slice(1).map((key) => [key, "shown"]) : []))),
      ...(d?.saved?.standard ? { realCsd: "shown" } : {}),
      ...(d?.sunilFileId || d?.preGtp ? { realGtp: "shown", compareGtp: "shown" } : {}),
    } as Row;
  });
}

/** The docket row's real documents: each file as a link (Puja, 16-Dec-26: "only available dikha rha h, link kyun ni h"). */
const REAL_FILES: Record<string, [string, (id: string) => string]> = {
  realGtp: ["realGtpFiles", (id) => `/api/gtp/real?id=${encodeURIComponent(id)}`],
  realCsd: ["realCsdFiles", (id) => `/api/enquiry/attachment?id=${encodeURIComponent(id)}&preview=1`],
  realDd: ["realDdFiles", (id) => `/api/enquiry/attachment?id=${encodeURIComponent(id)}&preview=1`],
};
const WORD_TONE: Record<string, "good" | "accent"> = { Required: "accent", Generated: "good", Compared: "good", "Both available": "accent", Available: "good" };
/** The docket row's word for a document: a badge when there is something, quiet text when not. */
const DocWord = ({ word }: { word: string }) => (WORD_TONE[word] ? <Badge tone={WORD_TONE[word]}>{word}</Badge> : <span className={muted}>{word || "–"}</span>);
const ItemsWord = ({ n, of, what }: { n: Row[string]; of: Row[string]; what: string }) => <Badge tone="accent">{`${n} of ${of} ${Number(of) === 1 ? "item has" : "items have"} ${what}`}</Badge>;
/** The item's one valid type test (user, 17-Dec-26): CPRI / ERDA first, then the most tests covered. The docket row says how many items have one. */
function TypeTestCell({ r }: { r: Row }) {
  if (!r.__child) return r.typeTestItems ? <ItemsWord n={r.typeTestItems} of={r.lineCount} what="a valid type test" /> : <DocWord word={str(r.typeTest)} />;
  const t = (r.__doc as unknown as DocLine | undefined)?.saved?.typeTest;
  if (!t) return <span className={muted}>No valid type test of this item</span>;
  return (
    <div className={cellBox}>
      {t.url ? <a href={t.url} target="_blank" rel="noopener noreferrer" className={fileLink}>{t.certNo}</a> : <span className="text-sm wrap-break-word">{t.certNo}</span>}
      {t.tests ? (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-accent-ink">{t.tests.length} tests, valid till {t.till.split("-").reverse().join("-")}</summary>
          <ul className="mt-1 list-disc pl-4 text-xs text-ink-2">{t.tests.map((x) => <li key={x}>{x}</li>)}</ul>
        </details>
      ) : <span className={muted}>Valid till {t.till.split("-").reverse().join("-")}. From the Type Test ledger: tests not read</span>}
      <span className={muted}>{t.lab}</span>
    </div>
  );
}
function RealFiles({ r, column }: { r: Row; column: string }) {
  const [key, href] = REAL_FILES[column];
  const files = r[key] ? (JSON.parse(str(r[key])) as { id: string; name: string }[]) : [];
  // the items' pre-approved GTPs: how many (user, 16-Dec-26), and each as a link beside the docket's own GTP (user, 17-Dec-26)
  const pre = column === "realGtp" && r.preGtpFiles ? (JSON.parse(str(r.preGtpFiles)) as { href: string; name: string }[]) : [];
  if (!files.length && column === "realCsd" && r.stdCsdItems) return <ItemsWord n={r.stdCsdItems} of={r.lineCount} what="a standard CSD" />;
  if (!files.length && !pre.length) return <DocWord word={str(r[column])} />;
  return (
    <div className="grid max-h-24 justify-items-start gap-1 overflow-y-auto">
      {files.map((f) => (
        <a key={f.id} href={href(f.id)} target="_blank" rel="noopener noreferrer" title={f.name} onClick={(e) => e.stopPropagation()} className={fileLink}>{f.name}</a>
      ))}
      {pre.length > 0 && <ItemsWord n={r.gtpItemsPre} of={r.gtpItems} what="a pre-approved GTP" />}
      {pre.map((f) => (
        <PreLink key={f.href + f.name} {...f} />
      ))}
    </div>
  );
}

/** The GTP / CSD / drum drawing cells of a line row, by part; the docket row shows its own words, and links to its real files. */
const docCells: Record<string, (r: Row) => ReactNode> = { typeTest: (r: Row) => <TypeTestCell r={r} />, ...Object.fromEntries(DOCS.flatMap((kind) => (Object.entries(DOC_KEYS[kind[0]]) as [DocPart, string][]).map(([part, key]) => [
  key,
  (r: Row) => (r.__child ? <DocCell d={r.__doc as unknown as DocLine | undefined} kind={kind} part={part} /> : part === "real" ? <RealFiles r={r} column={key} /> : key === "lineGtp" && str(r[key]) ? <DocketGtp r={r} /> : (key === "lineCsd" || key === "lineDd") && str(r[key]) ? <DocketDrawing r={r} kind={key === "lineCsd" ? "CSD" : "DD"} label={kind[3]} required={/(^|; )Required/.test(str(r[key]))} /> : key === "compareGtp" ? <DocketCompare r={r} /> : <DocWord word={str(r[key])} />),
]))) };

/** The AI costing sheet, opened in Google Sheets only: no PDF, no download (Puja, 16-Dec-26). */
function AutoCosting({ r, mayCost }: { r: Row; mayCost: boolean }) {
  const docket = str(r.docketNumber), key = `${docket}:costing`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const href = made ? `/api/costing-run/${made.id}/sheet` : str(r.aiCosting);
  const run = () => start(async () => {
    setError(null);
    const res = await runDraftCosting(docket).catch(() => ({ success: false as const, error: "Could not reach the server. Try again.", runId: undefined, revision: undefined }));
    if (res.success && res.runId) setMade(key, { id: res.runId, status: `Rev ${res.revision} made now` });
    else setError(res.error ?? "The costing was not made.");
  });
  return (
    <div className={cellBox}>
      {!href && !mayCost && !str(r.notCostedWhy) && <span className={muted}>Not costed</span>}
      {made && <Badge tone="good">{made.status}</Badge>}
      <span className="flex flex-wrap items-center gap-1">
        {mayCost && <SmallButton size="sm" disabled={busy} aria-busy={busy} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={run}>{busy ? "Working..." : href ? "Generate again" : "Generate"}<span className="sr-only"> the costing of {docket}</span></SmallButton>}
        {href && <Open href={href}>Open</Open>}
      </span>
      {!href && str(r.notCostedWhy) && <span className={muted}>{str(r.notCostedWhy)}</span>}
      {error && <span role="alert" className="text-xs text-bad">{error}</span>}
    </div>
  );
}
const GAP_TONE: Record<string, "good" | "accent" | "warning"> = { "Within 0.5%": "good", "Within 3%": "accent", "Over 3%": "warning" };
/** The auto costing against the costing team's sheet: the gap, its reasons, and the Compare window (user, 16-Dec-26). */
function CostingCompare({ r }: { r: Row }) {
  const docket = str(r.docketNumber), key = `${docket}:costing-compare`;
  const costed = useSyncExternalStore(onMade, () => madeDocs.get(`${docket}:costing`), () => undefined);
  const now = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  const costing = useContext(GtpCompareContext)?.costing;
  const gap = now?.status ?? str(r.costingGap), why = now ? now.message : str(r.costingDiff);
  const auto = !!costed || !!str(r.aiCosting), real = !!str(r.teamCosting);
  return (
    <div className={cellBox}>
      {auto && real && costing && <CostingCompareSheet docket={docket} {...costing} onCompared={(c) => setMade(key, { id: "", status: c.gap, message: c.summary })} />}
      {gap ? <Badge tone={GAP_TONE[gap] ?? "neutral"}>{gap}</Badge> : <span className={muted}>{!real ? "No real costing to compare with" : !auto ? "Generate the auto costing to compare" : "Not compared"}</span>}
      {gap && why && <span className={`${muted} whitespace-pre-line wrap-break-word`}>{why}</span>}
    </div>
  );
}
/** What the MD's price-move rule asks on this docket, with its calculation, mails and approval (user, 17-Dec-26). */
function PriceMoveCell({ r }: { r: Row }) {
  const docket = str(r.docketNumber), key = `${docket}:price-move`;
  const now = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  const step = str(r.priceMoveStep);
  if (!step) return null;
  return (
    <div className={cellBox}>
      <Badge tone={now ? "good" : /approve$/.test(step) ? "warning" : /sent|again$/.test(step) ? "good" : "neutral"}>{now?.status ?? step}</Badge>
      <PriceMoveSheet docket={docket} onChange={(status) => setMade(key, { id: "", status })} />
    </div>
  );
}
const costingCell = (mayCost: boolean) => ({ priceMoveStep: (r: Row) => (r.__child ? null : <PriceMoveCell r={r} />), costingGap: (r: Row) => (r.__child ? null : <CostingCompare r={r} />), aiCosting: (r: Row) => (r.__child ? null : <AutoCosting r={r} mayCost={mayCost} />) });

/** The docket's attachment, its annexed files and its factory GTP. */
function attachedFiles(r: Row): AttachedFile[] {
  const att = str(r.attachment);
  const list = (v: Row[string] | undefined) => (v ? (JSON.parse(str(v)) as { id: string; name: string }[]) : []);
  return [
    ...(att ? [{ name: "Enquiry attachment", href: /^https?:\/\//i.test(att) ? att : null }] : []),
    ...list(r.attachmentFiles).map((f) => ({ name: f.name, href: `/api/enquiry/attachment?id=${encodeURIComponent(f.id)}` })),
    ...list(r.realGtpFiles).map((f) => ({ name: f.name, href: `/api/gtp/real?id=${encodeURIComponent(f.id)}`, note: "Sunilji's GTP" })),
  ];
}

/** Docket number and its attachments, with its parallel docket under it, in one column (Puja, 15-Dec-26). */
const OpenDocketContext = createContext<(docket: string, part?: string) => void>(() => {});

/** A docket's details in a window that slides in from the side; only the docket number opens it, not the row (user, 16-Dec-26). */
function DocketWindow({ children }: { children: ReactNode }) {
  const load = useContext(GtpCompareContext)?.openDocket;
  const [docket, setDocket] = useState("");
  const [part, setPart] = useState("");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<{ docket: string; data: Awaited<ReturnType<typeof openDocket>>; error?: string } | null>(null);
  // `p`: the docket's cable (C) or conductor (CO) part only
  const show = useCallback((d: string, p = "") => {
    setDocket(d);
    setPart(p);
    setOpen(true);
    setShown(null); // read again on every opening: the fields may have been edited
    const key = d + "|" + p;
    load?.(d, p || null).then((data) => setShown({ docket: key, data, error: data ? undefined : "This docket was not found." }), () => setShown({ docket: key, data: null, error: "The details could not be read. Close the window and try again." }));
  }, [load]);
  const now = shown?.docket === docket + "|" + part ? shown : null;
  const parts = now?.data?.parts;
  return (
    <OpenDocketContext value={show}>
      {children}
      <Sheet open={open} onClose={() => setOpen(false)} title={`Docket ${docket}`} width="56rem"
        header={<div className="grid gap-1.5"><h2 className="text-lg font-semibold">{now?.data?.title ?? `Docket ${docket}`}</h2>{now?.data?.badges}
          {parts && (
            <div role="group" aria-label="Part" className="flex flex-wrap items-center gap-1.5">
              {([["", "Whole docket", null], ["C", `${docket}C Cable`, parts.C], ["CO", `${docket}CO Conductor`, parts.CO]] as const).filter(([p]) => (p ? parts[p] !== null : parts.whole)).map(([p, label, n]) => (
                <ToggleBadge key={p} on={part === p} onClick={() => show(docket, p)} count={n ?? undefined}>{label}</ToggleBadge>
              ))}
            </div>
          )}</div>}>
        {now?.data?.body ?? <p role={now ? "alert" : "status"} className={muted}>{now?.error ?? "Reading the details..."}</p>}
      </Sheet>
    </OpenDocketContext>
  );
}

/** Under the docket number: its parts, each a button that opens it (user, 24-Dec-26): a docket of cables and conductors has two, each with its own window; a docket of one kind opens whole. */
function PartBadges({ r }: { r: Row }) {
  const open = useContext(OpenDocketContext);
  const given = useContext(GtpCompareContext)?.parts ?? [];
  // only the parts given to the reader: the other kind's lines are not counted here
  const docket = str(r.docketNumber), c = given.includes("C") ? Number(r.cableLines) || 0 : 0, co = given.includes("CO") ? Number(r.conductorLines) || 0 : 0;
  if (!given.length) return null;
  // never blank (user, 24-Dec-26): a docket with no item lines says so, and lines whose part is not read yet are counted
  const lines = Number(r.lineCount) || 0, left = lines - (Number(r.cableLines) || 0) - (Number(r.conductorLines) || 0);
  if (!lines) return <span><Badge tone="neutral">No items yet</Badge></span>;
  const undecided = left > 0 && <Badge tone="warning">{`Not decided ${left}`}</Badge>;
  return (
    <span className="flex flex-wrap gap-1">
      {([["C", c, "cable"], ["CO", co, "conductor"]] as const).filter(([, n]) => n > 0).map(([p, n, word]) => (
        <button key={p} type="button" aria-haspopup="dialog" aria-label={`${docket}${p}: ${n} ${word} ${n === 1 ? "line" : "lines"}`} onClick={() => open(docket, p)} className="press rounded-full hover:underline"><Badge tone="accent">{p}<span className="num font-semibold">{n}</span></Badge></button>
      ))}
      {undecided}
    </span>
  );
}

function DocketButton({ docket }: { docket: string }) {
  const open = useContext(OpenDocketContext);
  return <button type="button" aria-haspopup="dialog" onClick={() => open(docket)} className={cn(link, "text-left")}>{docket}</button>;
}

const DOCKET_CELL = {
  docketNumber: (r: Row) => r.__child ? null : (
    <div className="grid gap-0.5">
      <span className="flex flex-wrap items-center gap-x-1.5"><DocketButton docket={str(r.docketNumber)} /><Attachments docket={str(r.docketNumber)} files={attachedFiles(r)} /></span>
      <PartBadges r={r} />
      {str(r.parallelDocket) && <span className="text-label text-ink-2">{r.createdIn === "App" ? "Smartsheet" : "App"}: {str(r.parallelDocket)}</span>}
    </div>
  ),
};

const DOCKET_ITEMS = { label: "item lines", children: loadLines };

/** The enquiry list for those who may not edit it: the same collapsible item lines, no edits. */
export function EnquiriesReadTable({ props, compare }: { compare: GtpCompareProps; props: ServerDataTableProps }) {
  return <GtpCompareContext value={compare}><DocketWindow><ServerDataTable {...props} expand={DOCKET_ITEMS} cells={{ ...DOCKET_CELL, ...costingCell(false), ...docCells }} /></DocketWindow></GtpCompareContext>;
}
