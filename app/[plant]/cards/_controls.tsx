"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { confirmIssue, regenerateCards } from "./actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";

/** Every stored issue, newest first. The newest needs no query string. */
export function IssuePicker({ current, issues }: { current: number; issues: { id: number; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  if (issues.length < 2) return null;
  return (
    <Select className="shrink-0" aria-label="Card version" value={current} onChange={(e) => router.push(Number(e.target.value) === issues[0].id ? path : `${path}?issue=${e.target.value}`)}>
      {issues.map((i, n) => (
        <option key={i.id} value={i.id}>
          {i.name}
          {n === 0 ? " (latest)" : ""}
        </option>
      ))}
    </Select>
  );
}

export type SfgSnapshot = { id: number; takenAt: string; lastSeenAt: string; sfgPulledAt: string | null };

/** "11 Dec, 14:05" in the reader's clock (the plant's, IST). */
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
/** The SFG pull time "2026-12-11 09:00 IST" as "11 Dec 09:00"; the store time when it has none. */
function pulled(s: SfgSnapshot) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(s.sfgPulledAt ?? "");
  return m ? `${Number(m[3])} ${new Date(Date.UTC(2000, Number(m[2]) - 1)).toLocaleString("en", { month: "short", timeZone: "UTC" })} ${m[4]}` : when(s.takenAt);
}
/** A Date as the value of <input type="datetime-local">, in the reader's clock. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/**
 * A new version of the cards (made only here or by MCP generate_cards): its name, a note, and which SFG data it plans
 * from – the latest (every source is synced first) or the data stored at a chosen time in the last `days` days.
 */
export function RegenerateButton({ nextNo, snapshots, days }: { nextNo: number; snapshots: SfgSnapshot[]; days: number }) {
  const [error, run, pending] = useActionState(regenerateCards, null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"latest" | "at">("latest");
  const [at, setAt] = useState(() => (snapshots[0] ? local(new Date(snapshots[0].lastSeenAt)) : ""));
  // The data in force at the chosen time: the newest snapshot taken at or before it (lib/cards/snapshot.ts snapshotAt).
  const atDate = at ? new Date(at) : null;
  const used = atDate ? snapshots.find((s) => new Date(s.takenAt) <= atDate) ?? null : null;
  const blocked = mode === "at" && !used;
  const now = new Date();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) startTransition(() => run({ name, note, sfgAt: mode === "at" && atDate ? atDate.toISOString() : null }));
      }}
    >
      <Field label="Card name">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={`Production Card No. ${nextNo}`} aria-describedby="card-name-help" />
        <span id="card-name-help" className="text-caption text-ink-3">
          Printed on every card page instead of the number. Leave empty for Production Card No. {nextNo}.
        </span>
      </Field>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Why this version (optional)" />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-label font-medium text-ink">SFG data</legend>
        <div role="radiogroup" aria-label="SFG data" className="inline-flex w-fit gap-0.5 rounded-control bg-hover p-0.5">
          {(
            [
              ["latest", "Latest – sync now"],
              ["at", "As of a date & time"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={mode === v}
              onClick={() => setMode(v)}
              className={`press ease-move h-8 rounded-sm px-3 text-md ${mode === v ? "card bg-surface font-medium text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "latest" ? (
          <p className="text-caption text-ink-3">Every source is read again first; takes a minute or two.</p>
        ) : !snapshots.length ? (
          <p className="text-caption text-critical">No SFG data stored in the last {days} days. Use Latest.</p>
        ) : (
          <>
            <Input type="datetime-local" aria-label="SFG data as of" value={at} min={local(new Date(now.getTime() - days * 86_400_000))} max={local(now)} onChange={(e) => setAt(e.target.value)} className="w-fit" />
            {/* Each stored pull is one click away; the clock picks any moment in between. */}
            <div className="flex flex-wrap gap-1" aria-label="Stored SFG data">
              {snapshots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  // The last moment this data was in force: always inside the window.
                  onClick={() => setAt(local(new Date(s.lastSeenAt)))}
                  aria-pressed={used?.id === s.id}
                  className={`press num h-7 rounded-sm border px-2 text-sm ${used?.id === s.id ? "border-accent bg-accent-soft font-medium text-accent-ink" : "border-line-2 text-ink-2 hover:bg-hover"}`}
                >
                  SFG {pulled(s)}
                </button>
              ))}
            </div>
            <p role="status" className={`text-caption ${used ? "text-ink-2" : "text-critical"}`}>
              {used
                ? `Plans from the SFG pull of ${pulled(used)} (in force ${when(used.takenAt)} – ${when(used.lastSeenAt)}). Club & Run as last synced; nothing is synced.`
                : `No SFG data stored at or before this time. Pick a later time.`}
            </p>
          </>
        )}
      </fieldset>
      {error && !pending && (
        <p role="alert" className="whitespace-pre-line text-caption text-critical">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={pending} disabled={blocked} className="w-fit">
        {pending ? "Making the new version…" : "Make new version"}
      </Button>
    </form>
  );
}

/** Takes the review mark off the issue. */
export function ConfirmButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <Button loading={pending} onClick={() => start(() => confirmIssue(id))}>
      Confirm issue
    </Button>
  );
}
