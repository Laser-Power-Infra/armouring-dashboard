"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import type { DocRules } from "@/lib/sales/inspection-docs";
import { saveDocRules } from "./actions";

export function DocRulesForm({ rules, canEdit }: { rules: DocRules; canEdit: boolean }) {
  const router = useRouter();
  const [days, setDays] = useState(String(rules.docLeadDays));
  const [docs, setDocs] = useState(rules.documents.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Ready days before the inspection">
        <Input type="number" min={0} max={30} step={1} value={days} onChange={(e) => setDays(e.target.value)} disabled={!canEdit} className="w-32" />
      </Field>
      <Field label="Documents, one per line">
        <textarea value={docs} onChange={(e) => setDocs(e.target.value)} disabled={!canEdit} rows={6} className="w-96 max-w-full rounded-control border border-line bg-surface px-3 py-2 text-body text-ink" />
      </Field>
      {canEdit ? (
        <Button variant="primary" loading={pending} onClick={() => start(async () => { const e = await saveDocRules({ docLeadDays: days, documents: docs }); setError(e); if (!e) router.refresh(); })}>
          Save
        </Button>
      ) : (
        <p className="text-caption text-ink-2">Changing these needs the IS rules right.</p>
      )}
      {error && <p className="w-full text-label text-critical">{error}</p>}
    </div>
  );
}
