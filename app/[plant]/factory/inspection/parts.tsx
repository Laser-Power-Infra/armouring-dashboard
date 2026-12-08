"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/field";
import { addDrum, removeDrum, setDocReady, visitStep, type VisitStep } from "./actions";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<string | null>, after?: () => void) => start(async () => { const e = await fn(); setError(e); if (!e) { after?.(); router.refresh(); } });
  return { pending, error, run };
}

export function DocsChecklist({ offerNo, documents, ready, canEdit }: { offerNo: string; documents: string[]; ready: string[]; canEdit: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <div className="space-y-2">
      {documents.map((d) => (
        <Checkbox key={d} label={d} checked={ready.includes(d)} disabled={!canEdit || pending} onChange={(e) => run(() => setDocReady(offerNo, d, e.target.checked))} />
      ))}
      {!canEdit && <p className="text-caption text-ink-2">Marking documents needs the Inspection documents right.</p>}
      {error && <p className="text-label text-critical">{error}</p>}
    </div>
  );
}

export function DrumEntry({ offerNo, offerSlno, drums, canEdit }: { offerNo: string; offerSlno: number; drums: { id: number; drumNo: string; lengthM: number }[]; canEdit: boolean }) {
  const { pending, error, run } = useRun();
  const [drumNo, setDrumNo] = useState("");
  const [len, setLen] = useState("");
  if (!canEdit) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Drum no." placeholder="Drum no." value={drumNo} onChange={(e) => setDrumNo(e.target.value)} className="w-32" />
        <Input aria-label="Cut length (m)" type="number" min={0} step="any" placeholder="Length (m)" value={len} onChange={(e) => setLen(e.target.value)} className="w-32" />
        <Button variant="primary" loading={pending} onClick={() => run(() => addDrum({ offerNo, offerSlno, drumNo, lengthM: len }), () => (setDrumNo(""), setLen("")))}>
          Add drum
        </Button>
      </div>
      {drums.length > 0 && (
        <div className="flex flex-wrap gap-2 text-caption">
          {drums.map((d) => (
            <button key={d.id} type="button" disabled={pending} onClick={() => run(() => removeDrum(d.id))} className="rounded-control border border-line-2 px-2 py-1 text-ink-2 hover:border-critical hover:text-critical" title="Remove this drum">
              {d.drumNo} · {d.lengthM} m ✕
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-label text-critical">{error}</p>}
    </div>
  );
}

export function VisitControls({ offerNo, status, scheduledOn, reportReceivedOn, reportEnteredOn, canEdit }: { offerNo: string; status: string | null; scheduledOn: string | null; reportReceivedOn: string | null; reportEnteredOn: string | null; canEdit: boolean }) {
  const { pending, error, run } = useRun();
  const [date, setDate] = useState(scheduledOn ?? "");
  if (!canEdit) return <p className="text-caption text-ink-2">Recording the inspection needs the Inspection documents right.</p>;
  const step = (s: VisitStep, d?: string) => run(() => visitStep(offerNo, s, d));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Inspection date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
        <Button variant="quiet" loading={pending} onClick={() => step("schedule", date)}>Set inspection date</Button>
        {status !== "ongoing" && status !== "completed" && <Button variant="quiet" loading={pending} onClick={() => step("not came")}>Inspector did not come: next day</Button>}
        {status !== "ongoing" && status !== "completed" && <Button variant="primary" loading={pending} onClick={() => step("start")}>Inspection started</Button>}
        {status === "ongoing" && <Button variant="primary" loading={pending} onClick={() => step("complete")}>Inspection completed</Button>}
        {status === "completed" && !reportReceivedOn && <Button variant="primary" loading={pending} onClick={() => step("report received")}>Report received today</Button>}
        {status === "completed" && reportReceivedOn && !reportEnteredOn && <Button variant="primary" loading={pending} onClick={() => step("report entered")}>Report entered today</Button>}
      </div>
      {(reportReceivedOn || reportEnteredOn) && <p className="text-caption text-ink-2">Report received {reportReceivedOn ?? "–"} · entered {reportEnteredOn ?? "–"}</p>}
      {error && <p className="text-label text-critical">{error}</p>}
    </div>
  );
}
