"use client";

// Ported from laser-tender components/EnquiryForm.tsx (whole component), in our field and button components.
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import type { FormField } from "@/lib/tender/enquiry-write";
import { addItemAction, createEnquiryAction, updateEnquiryAction, updateItemAction } from "./actions";

export type EnquiryFormTarget = { op: "createEnquiry" } | { op: "updateEnquiry"; docketNo: string } | { op: "addItem"; docketNo: string } | { op: "updateItem"; id: string };

export interface FieldSource {
  source: string;
  confidence: string;
  note?: string;
}
const SOURCE_LABEL: Record<string, string> = { mail: "from the mail", history: "from past enquiries", ai: "read by AI" };

/** laser-tender components/EnquiryForm.tsx:26. Small tag under a field of a mail-created enquiry; low confidence and "nothing found" are marked for checking. */
function SourceTag({ s, blank }: { s?: FieldSource; blank: boolean }) {
  if (!s) return null;
  const check = s.confidence === "low" || blank;
  return (
    <span className={`text-caption ${check ? "font-semibold text-warning" : "text-ink-2"}`} title={s.note}>
      {blank ? "Not filled" : (SOURCE_LABEL[s.source] ?? s.source)}
      {check ? " - please check" : s.confidence === "medium" ? " (likely)" : ""}
      {s.note ? `: ${s.note.length > 90 ? s.note.slice(0, 90) + "..." : s.note}` : ""}
    </span>
  );
}

const SELECT_MAX = 50; // laser-tender EnquiryForm.tsx:36: longer lists (parties, utilities, ERP items, countries) become a searchable <input list>

export function EnquiryForm({
  fields,
  options,
  initial = {},
  sources,
  target,
  submitLabel,
}: {
  fields: FormField[];
  options: Record<string, string[]>;
  initial?: Record<string, string | null>;
  sources?: Record<string, FieldSource>;
  target: EnquiryFormTarget;
  submitLabel: string;
}) {
  const uid = useId();
  const router = useRouter();
  const start = (f: FormField) => (f.type === "checkbox" ? initial[f.name] === "true" : (initial[f.name] ?? ""));
  const [values, setValues] = useState<Record<string, string | boolean>>(() => Object.fromEntries(fields.map((f) => [f.name, start(f)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const set = (name: string, v: string | boolean) => {
    setValues((prev) => ({ ...prev, [name]: v }));
    setSaved("");
  };
  // laser-tender EnquiryForm.tsx:50: Quotation No. also takes typed quotation numbers, so it stays free text with suggestions.
  const asSelect = (f: FormField, opts: string[]) => opts.length >= 2 && opts.length <= SELECT_MAX && f.name !== "quotation_no";

  // laser-tender EnquiryForm.tsx:52
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
    // Send only what the user changed: other people own other columns of the same row.
    const dirty = Object.fromEntries(fields.filter((f) => values[f.name] !== start(f)).map((f) => [f.name, values[f.name]]));
    if (Object.keys(dirty).length === 0) {
      setError("Nothing to save: no field was changed.");
      return;
    }
    setBusy(true);
    try {
      const failed = (res: { success: boolean; error?: string }) => {
        if (res.success) return false;
        setError(res.error || "Could not save.");
        return true;
      };
      if (target.op === "createEnquiry") {
        const res = await createEnquiryAction(dirty);
        if (!failed(res)) router.push(`/enquiry/edit/${encodeURIComponent(res.data!.docketNo)}`);
      } else if (target.op === "addItem") {
        if (failed(await addItemAction(target.docketNo, dirty))) return;
        router.push(window.location.pathname); // back to the item list, which now shows the new line
      } else {
        const res = target.op === "updateEnquiry" ? await updateEnquiryAction(target.docketNo, dirty) : await updateItemAction(target.id, dirty);
        if (failed(res)) return;
        const n = res.data!.changed.length;
        setSaved(n ? `Saved (${n} field${n === 1 ? "" : "s"} changed).` : "Already up to date: nothing changed.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  const groups = [...new Set(fields.map((f) => f.group))];
  const lists = [...new Set(fields.filter((f) => f.picklist && !asSelect(f, options[f.picklist] ?? [])).map((f) => f.picklist as string))].filter((k) => options[k]?.length);

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      {groups.map((g) => (
        <fieldset key={g} className="flex flex-col gap-3">
          <legend className="mb-3 text-title">{g}</legend>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {fields
              .filter((f) => f.group === g)
              .map((f) => {
                const v = values[f.name];
                const opts = f.picklist ? (options[f.picklist] ?? []) : [];
                if (f.type === "checkbox") return <Checkbox key={f.name} label={f.label} checked={v === true} onChange={(e) => set(f.name, e.target.checked)} className="self-end" />;
                return (
                  <div key={f.name} className="flex flex-col gap-1">
                    <Field label={f.label}>
                      {asSelect(f, opts) ? (
                        <Select className="w-full" value={v as string} onChange={(e) => set(f.name, e.target.value)}>
                          <option value="">(blank)</option>
                          {/* keep a stored value that is no longer in the list instead of silently dropping it */}
                          {v && !opts.includes(v as string) && <option value={v as string}>{v as string}</option>}
                          {opts.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          type={f.type}
                          step={f.type === "number" ? "any" : undefined}
                          list={f.picklist && opts.length ? `${uid}-list-${f.picklist}` : undefined}
                          placeholder={f.picklist && opts.length ? "Type to search" : undefined}
                          autoComplete="off"
                          value={v as string}
                          onChange={(e) => set(f.name, e.target.value)}
                        />
                      )}
                    </Field>
                    {f.hint && <span className="text-caption text-ink-2">{f.hint}</span>}
                    <SourceTag s={sources?.[f.name]} blank={v === ""} />
                  </div>
                );
              })}
          </div>
        </fieldset>
      ))}
      {lists.map((k) => (
        <datalist key={k} id={`${uid}-list-${k}`}>
          {options[k].map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy}>
          {busy ? "Saving..." : submitLabel}
        </Button>
        {error && (
          <p role="alert" className="text-label font-semibold text-critical">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="text-label font-semibold text-good">
            {saved}
          </p>
        )}
      </div>
    </form>
  );
}
