"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import type { OfferRules } from "@/lib/sales/offer-plan";
import { saveOfferRules } from "./actions";

/** The two offer rules; read-only without the edit.settings permission (admin). */
export function OfferRulesForm({ rules, canEdit }: { plant: string; rules: OfferRules; canEdit: boolean }) {
  const router = useRouter();
  const [days, setDays] = useState(String(rules.callLeadDays));
  const [lakh, setLakh] = useState(String(rules.partOfferMinValue / 1e5));
  const [monday, setMonday] = useState(rules.mondayToSaturday);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const e = await saveOfferRules({ callLeadDays: days, partOfferMinLakh: lakh, mondayToSaturday: monday });
      setError(e);
      if (!e) router.refresh();
    });
  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Inspection days after the call">
        <Input type="number" min={0} max={60} step={1} value={days} onChange={(e) => setDays(e.target.value)} disabled={!canEdit} className="w-32" />
      </Field>
      <Field label="Part offer from order value (₹ lakh)">
        <Input type="number" min={0} step="any" value={lakh} onChange={(e) => setLakh(e.target.value)} disabled={!canEdit} className="w-40" />
      </Field>
      <Checkbox label="Offer due on a Monday is raised the Saturday before" checked={monday} onChange={(e) => setMonday(e.target.checked)} disabled={!canEdit} className="pb-1" />
      {canEdit ? (
        <Button variant="primary" loading={pending} onClick={save}>
          Save
        </Button>
      ) : (
        <p className="text-caption text-ink-2">Settings and thresholds: only the admin can change these.</p>
      )}
      {error && <p className="w-full text-label text-critical">{error}</p>}
    </div>
  );
}
