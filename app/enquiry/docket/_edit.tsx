"use client";

// laser-tender components/TenderDetailSheet.tsx:156-276 "Editable Fields" (same autosave: blur / Enter, Escape restores)
// and app/page.tsx:476-510 "Allocate tender".
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/panel";
import { Field, Input, Select } from "@/components/ui/field";
import { allocateTendersAction, editEnquiry } from "./actions";

export type Editable = {
  docketNumber: string;
  allocatedTo: string | null;
  status: string | null;
  contactNo: string | null;
  emailId: string | null;
  emailSubjectLine: string | null;
  reverseAuction: string | null;
  lostStillScope: string | null;
  contractNo: string | null;
};

const textarea = "min-h-20 w-full rounded-control border border-line bg-surface px-3 py-2 text-body text-ink hover:border-ink-3 disabled:opacity-50";

/** A toggle pair (Yes / No, Lost / Still Scope): clicking the set one clears it (TenderDetailSheet.tsx:241-273). */
function Toggle({ value, options, disabled, onPick }: { value: string | null; options: string[]; disabled: boolean; onPick: (v: string | null) => void }) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <Button key={o} variant={value === o ? "primary" : "secondary"} aria-pressed={value === o} disabled={disabled} onClick={() => onPick(value === o ? null : o)}>
          {o === "yes" ? "Yes" : o === "no" ? "No" : o}
        </Button>
      ))}
    </div>
  );
}

export function EditableFields({ row, options, canEdit }: { row: Editable; options: string[]; canEdit: boolean }) {
  const [saved, setSaved] = useState(row);
  const [draft, setDraft] = useState(row);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function save(field: keyof Editable, value: string | null) {
    const before = saved[field];
    if ((value || null) === (before || null)) return;
    setBusy(field);
    setError(null);
    setNote(null);
    const r = await editEnquiry(row.docketNumber, field, value).catch(() => ({ success: false, error: "Could not save. Try again." }) as const);
    setBusy(null);
    if (!r.success) {
      setError(r.error ?? "Could not save the change.");
      setDraft((d) => ({ ...d, [field]: before }));
      return;
    }
    setSaved((s) => ({ ...s, [field]: value || null }));
    setDraft((d) => ({ ...d, [field]: value || null }));
    if ("updatedDocketNumbers" in r && r.updatedDocketNumbers?.length) setNote(`Also allocated the same party's ${r.updatedDocketNumbers.length} other docket(s): ${r.updatedDocketNumbers.join(", ")}`);
  }

  const off = !canEdit;
  const saving = (f: string) => (busy === f ? " (saving…)" : "");
  const text = (field: "status" | "contactNo" | "emailId" | "emailSubjectLine", label: string, multi: boolean) => {
    const props = {
      value: draft[field] ?? "",
      disabled: off || busy === field,
      placeholder: "–",
      onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [field]: e.target.value })),
      onBlur: () => save(field, draft[field] || null),
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !multi) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          setDraft((d) => ({ ...d, [field]: saved[field] }));
          e.currentTarget.blur();
        }
      },
    };
    return <Field label={`${label}${saving(field)}`}>{multi ? <textarea {...props} rows={3} className={textarea} /> : <Input {...props} />}</Field>;
  };
  const awarded = !!row.contractNo && row.contractNo.trim() !== "";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={`Allocated To${saving("allocatedTo")}`}>
        <Select
          value={saved.allocatedTo ?? ""}
          disabled={off || !!saved.allocatedTo || busy === "allocatedTo"}
          title={saved.allocatedTo ? "Assignment is permanent" : "Select an assignee"}
          onChange={(e) => e.target.value && save("allocatedTo", e.target.value)}
        >
          <option value="">Select assignee</option>
          {saved.allocatedTo && !options.includes(saved.allocatedTo) && <option value={saved.allocatedTo}>{saved.allocatedTo}</option>}
          {options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
      </Field>
      {text("contactNo", "Contact No", false)}
      {text("status", "Status", true)}
      {text("emailSubjectLine", "Email Subject Line", true)}
      {text("emailId", "Email Id", false)}
      <div className="flex flex-col gap-1.5 text-label font-medium text-ink-2">
        Reverse Auction{saving("reverseAuction")}
        <Toggle value={saved.reverseAuction} options={["yes", "no"]} disabled={off || busy === "reverseAuction"} onPick={(v) => save("reverseAuction", v)} />
      </div>
      <div className="flex flex-col gap-1.5 text-label font-medium text-ink-2">
        Lost / Still Scope{saving("lostStillScope")}
        {awarded ? (
          <span className="flex flex-col gap-1">
            <span>
              <Badge tone="good">Awarded</Badge>
            </span>
            <span className="font-normal text-caption">Contract exists – status is Awarded</span>
          </span>
        ) : (
          <Toggle value={saved.lostStillScope} options={["Lost", "Still Scope"]} disabled={off || busy === "lostStillScope"} onPick={(v) => save("lostStillScope", v)} />
        )}
      </div>
      {(error || note || off) && (
        <p role={error ? "alert" : undefined} className={`sm:col-span-2 text-label ${error ? "text-critical" : "text-ink-2"}`}>
          {error ?? note ?? "View only: changing these needs an enquiry or tender role (ask the admin)."}
        </p>
      )}
    </div>
  );
}

/** laser-tender app/page.tsx:476-510: round-robin allocation of the unallocated dockets, then a summary per category. */
export function AllocateButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="max-w-md text-label text-ink-2">{msg}</span>}
      <Button
        variant="primary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await allocateTendersAction();
            if (!r.success) return setMsg(r.error ?? "Failed to allocate tenders.");
            const summary = Object.entries(r.allocationSummary ?? {})
              .map(([category, { total: _total, skipped, ...people }]) => `${category}: ${Object.entries(people).map(([n, c]) => `${n} ${c}`).join(", ")}${skipped ? ` (${skipped} skipped)` : ""}`)
              .join(" · ");
            setMsg(`Allocated ${r.updatedCount ?? 0} tenders. ${summary}`);
          })
        }
      >
        Allocate tender
      </Button>
    </span>
  );
}
