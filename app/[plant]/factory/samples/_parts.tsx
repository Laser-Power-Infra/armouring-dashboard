"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/panel";
import { saveReading, setLotLimit, startSampling, updateCheck } from "./actions";

/** Readings to at most 4 decimals: hides float noise such as 0.7999999999999999. */
const round = (n: number) => Number(n.toFixed(4));

type LotOption = { lotNo: string; label: string; insulation: string | null };

/** Start sampling: lot, stage, drums in the lot. The app then picks the drums to cut. */
export function StartSampling({ plant, lots, stages }: { plant: string; lots: LotOption[]; stages: { key: string; label: string }[] }) {
  const router = useRouter();
  const [f, setF] = useState({ lotNo: "", stage: "", drums: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await startSampling({ lotNo: f.lotNo, stage: f.stage, drums: Number(f.drums) });
          if (!r.ok) return setError(r.error);
          router.push(`/${plant}/factory/samples/${r.id}`);
        });
      }}
    >
      <Field label="Lot (Club & Run)">
        <Select value={f.lotNo} onChange={(e) => (setF({ ...f, lotNo: e.target.value }), setError(null))} className="w-full" required>
          <option value="">Choose</option>
          {lots.map((l) => (
            <option key={l.lotNo} value={l.lotNo}>
              {l.lotNo} {l.label ? `– ${l.label}` : ""} {l.insulation ? `(${l.insulation})` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Stage output">
        <Select value={f.stage} onChange={(e) => (setF({ ...f, stage: e.target.value }), setError(null))} className="w-full" required>
          <option value="">Choose</option>
          {stages.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Drums in the lot (N)">
        <Input inputMode="numeric" value={f.drums} onChange={(e) => (setF({ ...f, drums: e.target.value }), setError(null))} required />
      </Field>
      <div className="flex items-end gap-3">
        <Button type="submit" variant="primary" loading={pending}>
          Start sampling
        </Button>
      </div>
      {error && <p role="alert" className="text-label text-critical sm:col-span-2 lg:col-span-4">{error}</p>}
    </form>
  );
}

type Check = { id: number; name: string; unit: string | null; kind: string; limit: number | null; note: string | null };

/** The lot's own limits, for checks whose limit comes from the drawing / GTP. */
export function LotLimit({ lotId, check, value }: { lotId: number; check: Check; value: number | null }) {
  const router = useRouter();
  const [v, setV] = useState(value === null ? "" : String(value));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const why = await setLotLimit(lotId, check.id, v.trim() === "" ? null : Number(v));
          setError(why);
          if (!why) router.refresh();
        });
      }}
    >
      <Field label={`${check.name} – ${check.kind === "min" ? "at least" : "at most"}${check.unit ? ` (${check.unit})` : ""}`}>
        <Input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="w-32" />
      </Field>
      <Button type="submit" loading={pending}>
        Set
      </Button>
      {check.note && <span className="text-caption text-ink-2">{check.note}</span>}
      {error && <span role="alert" className="text-label text-critical">{error}</span>}
    </form>
  );
}

type Reading = { value: number | null; ok: boolean | null; pass: boolean };

/** One picked drum: a reading per check, Pass/Fail shown at once. */
export function DrumReadings({ lotId, drumNo, checks, readings, readOnly = false }: { lotId: number; drumNo: number; checks: (Check & { useLimit: number | null })[]; readings: Record<number, Reading>; readOnly?: boolean }) {
  return (
    <ul className="divide-y divide-line-2">
      {checks.map((c) => (
        <ReadingRow key={c.id} lotId={lotId} drumNo={drumNo} check={c} reading={readings[c.id] ?? null} readOnly={readOnly} />
      ))}
    </ul>
  );
}

function ReadingRow({ lotId, drumNo, check, reading, readOnly }: { lotId: number; drumNo: number; check: Check & { useLimit: number | null }; reading: Reading | null; readOnly: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(reading?.value === null || reading?.value === undefined ? "" : String(round(reading.value)));
  const [result, setResult] = useState<boolean | null>(reading?.pass ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (value: number | null, ok: boolean | null) =>
    start(async () => {
      const r = await saveReading(lotId, drumNo, check.id, value, ok);
      if (!r.ok) return setError(r.error);
      setError(null);
      setResult(r.pass);
      router.refresh();
    });
  const limitText = check.kind === "ok" ? "Pass / Fail" : check.useLimit === null ? "limit not set for this lot" : `${check.kind === "min" ? "≥" : "≤"} ${check.useLimit}${check.unit ? ` ${check.unit}` : ""}`;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <span className="min-w-48 text-label text-ink">
        {check.name} <span className="text-caption text-ink-2">({limitText})</span>
      </span>
      {readOnly ? (
        !reading ? <span className="text-caption text-ink-2">not entered</span> : check.kind !== "ok" && <span className="num text-label text-ink">{reading.value === null ? "–" : round(reading.value)}</span>
      ) : check.kind === "ok" ? (
        <span className="flex gap-2">
          <Button type="button" loading={pending} onClick={() => send(null, true)}>
            Pass
          </Button>
          <Button type="button" onClick={() => send(null, false)} disabled={pending}>
            Fail
          </Button>
        </span>
      ) : (
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), send(v.trim() === "" ? null : Number(v), null))}>
          <Input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="w-28" aria-label={`${check.name}, drum ${drumNo}`} />
          <Button type="submit" loading={pending} disabled={check.useLimit === null}>
            Save
          </Button>
        </form>
      )}
      {result !== null && <Badge tone={result ? "good" : "critical"}>{result ? "Pass" : "Fail"}</Badge>}
      {error && <span role="alert" className="text-label text-critical">{error}</span>}
    </li>
  );
}

/** "rules" right: a check's fixed limit (empty = per lot) and whether it is in use. */
export function CheckEdit({ id, limit, active }: { id: number; limit: number | null; active: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(limit === null ? "" : String(limit));
  const [on, setOn] = useState(active);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const why = await updateCheck(id, { limit: v.trim() === "" ? null : Number(v), active: on });
          setError(why);
          if (!why) router.refresh();
        });
      }}
    >
      <Input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="per lot" className="w-24" aria-label="Fixed limit" />
      <label className="flex items-center gap-1 text-label">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> in use
      </label>
      <Button type="submit" loading={pending}>
        Save
      </Button>
      {error && <span role="alert" className="text-label text-critical">{error}</span>}
    </form>
  );
}
