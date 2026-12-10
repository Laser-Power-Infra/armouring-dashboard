"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { MATCH_KINDS, MATCH_LABEL, type MatchKind } from "@/lib/factory/stages";
import { addDrawing, removeDrawing } from "./actions";

const empty = { title: "", url: "", matchKind: "fg_item" as MatchKind, matchValue: "" };

/** Add one drawing link. The match value offers the FG item codes and cable names already in the data. */
export function AddDrawing({ values, signedIn }: { values: Record<MatchKind, string[]>; signedIn: boolean }) {
  const [f, setF] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = useId();
  if (!signedIn) return <p className="text-label text-ink-2">Sign in to add a drawing.</p>;
  const set = (patch: Partial<typeof f>) => (setF((x) => ({ ...x, ...patch })), setError(null), setDone(null));
  const submit = () =>
    start(async () => {
      const why = await addDrawing(f);
      if (why) return setError(why);
      setDone(`Added "${f.title}". It now shows on every matching order.`);
      setF(empty);
    });
  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Drawing name">
        <Input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. 4C x 300 XLPE armoured – datasheet" required maxLength={200} />
      </Field>
      <Field label="Link (https://)">
        <Input type="url" value={f.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://drive.google.com/…" required inputMode="url" />
      </Field>
      <Field label="Matches on">
        <Select value={f.matchKind} onChange={(e) => set({ matchKind: e.target.value as MatchKind, matchValue: "" })} className="w-full">
          {MATCH_KINDS.map((k) => (
            <option key={k} value={k}>
              {MATCH_LABEL[k]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={MATCH_LABEL[f.matchKind]}>
        <Input value={f.matchValue} onChange={(e) => set({ matchValue: e.target.value })} list={list} required placeholder="Start typing to pick" />
        <datalist id={list}>
          {values[f.matchKind].map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={pending}>
          Add drawing
        </Button>
        {error && (
          <span role="alert" className="text-label text-critical">
            {error}
          </span>
        )}
        {done && (
          <span role="status" className="text-label text-good">
            {done}
          </span>
        )}
      </div>
    </form>
  );
}

/** Who may remove a drawing: an admin, or whoever added it while holding the "drawings" right. */
export type DrawingRemover = { email: string; admin: boolean; drawings: boolean } | null;

/** The factory-drawings table with Open and Remove per row. */
export function DrawingList({ table, me }: { table: ServerDataTableProps; me: DrawingRemover }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={{
        header: "",
        width: 220,
        cell: (r) => (
          <span className="flex items-center gap-3">
            <a href={String(r.url)} target="_blank" rel="noreferrer noopener" className="text-label font-medium text-primary hover:underline">
              Open
            </a>
            {me && (me.admin || (me.email === r.addedBy && me.drawings)) && <RemoveButton id={Number(r.id)} title={String(r.title)} />}
          </span>
        ),
      }}
    />
  );
}

/** Two steps, so a stray tap removes nothing: Remove, then Yes, remove. No browser dialog. */
function RemoveButton({ id, title }: { id: number; title: string }) {
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!ask)
    return (
      <Button variant="quiet" onClick={() => setAsk(true)} aria-label={`Remove ${title}`}>
        Remove
      </Button>
    );
  return (
    <span className="flex items-center gap-2">
      <Button variant="primary" loading={pending} onClick={() => start(async () => setError(await removeDrawing(id)))}>
        Yes, remove
      </Button>
      <Button onClick={() => (setAsk(false), setError(null))} disabled={pending}>
        Keep
      </Button>
      {error && (
        <span role="alert" className="text-caption text-critical">
          {error}
        </span>
      )}
    </span>
  );
}
