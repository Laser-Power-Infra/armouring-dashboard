"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { saveWhatsAppNumbers } from "./actions";

/** Account holder → WhatsApp no.; read-only without the "rules" right. */
export function WhatsAppForm({ owners, numbers, canEdit }: { owners: string[]; numbers: Record<string, string>; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = useState<Record<string, string>>(Object.fromEntries(owners.map((o) => [o, numbers[o] ?? ""])));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {owners.map((o) => (
          <Field key={o} label={o}>
            <Input inputMode="tel" placeholder="91 and mobile no." value={f[o] ?? ""} onChange={(e) => setF((x) => ({ ...x, [o]: e.target.value }))} disabled={!canEdit} className="w-full" />
          </Field>
        ))}
      </div>
      {canEdit ? (
        <Button variant="primary" loading={pending} onClick={() => start(async () => { const e = await saveWhatsAppNumbers(f); setError(e); if (!e) router.refresh(); })}>
          Save numbers
        </Button>
      ) : (
        <p className="text-caption text-ink-2">Changing these needs the IS rules right.</p>
      )}
      {error && <p className="text-label text-critical">{error}</p>}
    </div>
  );
}
