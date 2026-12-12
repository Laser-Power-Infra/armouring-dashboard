"use client";
// Ported from laser-tender components/CostingInputsForm.tsx and the run button / profit-limits form of app/costing/[docket]/page.tsx
// (eeec942), on our design system (components/ui). Server side: app/quotation/costing/[docket]/actions.ts (admin only).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { runDraftCosting, saveCostingInputs, saveProfitBands } from "@/app/quotation/costing/[docket]/actions";
import type { TypedInputs } from "@/lib/tender/costing/run";

export type CostingInputItem = {
  id: string; erp_item: string | null; unit: string | null; list_pct: Record<string, number | null>; typed: TypedInputs | null;
  // what the run uses when nothing is typed: the item's layer weights in the Circulars price list
  listed: TypedInputs["layers"];
};
type Msg = { ok: boolean; text: string } | null;

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <span role={msg.ok ? "status" : "alert"} className={`text-label ${msg.ok ? "text-good" : "text-critical"}`}>{msg.text}</span>;
}

/** laser-tender app/costing/[docket]/page.tsx:39 handleRun */
export function RunDraftButton({ docket }: { docket: string }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Note msg={msg} />
      <Button variant="primary" loading={running} onClick={async () => {
        setRunning(true); setMsg(null);
        const res = await runDraftCosting(docket);
        setMsg(res.success ? { ok: true, text: `Revision ${res.revision} made` } : { ok: false, text: res.error ?? "Draft costing failed" });
        setRunning(false); router.refresh();
      }}>{running ? "Running..." : "Run draft costing"}</Button>
    </span>
  );
}

/** laser-tender app/costing/[docket]/page.tsx:68-82 – the limits are flow_rules.va, shared with Business Flow. */
export function ProfitLimitsForm({ docket, green, amber }: { docket: string; green: number; amber: number }) {
  const pct = (f: number) => String(Math.round(f * 1e4) / 100);
  const [form, setForm] = useState({ green: pct(green), amber: pct(amber) });
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault();
      const r = await saveProfitBands(docket, Number(form.green), Number(form.amber));
      setMsg(r.success ? { ok: true, text: "Saved (Business Flow uses the same limits)" } : { ok: false, text: r.error ?? "Save failed" });
    }}>
      <Field label="OK from %"><Input className="w-24 text-right" inputMode="decimal" value={form.green} onChange={(e) => setForm((f) => ({ ...f, green: e.target.value }))} /></Field>
      <Field label="Puja review from %"><Input className="w-24 text-right" inputMode="decimal" value={form.amber} onChange={(e) => setForm((f) => ({ ...f, amber: e.target.value }))} /></Field>
      <span className="pb-2 text-label text-ink-2">below = MD approval</span>
      <Button type="submit">Save limits</Button>
      <Note msg={msg} />
    </form>
  );
}

const PCTS = [["mfg", "MFG %"], ["prof", "PROF %"], ["intt", "Intt %"], ["insp", "Insp %"], ["ttr", "TTR %"], ["extra", "Extra cons. %"]] as const;
type Key = (typeof PCTS)[number][0];
const toPct = (f: number | null | undefined) => (f == null ? "" : String(Math.round(f * 1e6) / 1e4)); // fraction -> "15"

function ItemForm({ docket, item, n }: { docket: string; item: CostingInputItem; n: number }) {
  const t = item.typed;
  // nothing typed yet: start from the item's weights in the Circulars price list
  const start = t?.layers.length ? t.layers : item.listed;
  const [layers, setLayers] = useState<{ rm_name: string; kg: string }[]>(start.length ? start.map((l) => ({ rm_name: l.rm_name, kg: String(l.kg) })) : [{ rm_name: "", kg: "" }]);
  const [pct, setPct] = useState<Record<Key, string>>(Object.fromEntries(PCTS.map(([k]) => [k, toPct(t?.pct?.[k])])) as Record<Key, string>);
  const [drum, setDrum] = useState(t?.drum_per_km ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true); setMsg(null);
    const res = await saveCostingInputs(docket, item.id, {
      layers: layers.filter((l) => l.rm_name.trim() || l.kg.trim()).map((l) => ({ rm_name: l.rm_name, kg: Number(l.kg) })),
      pct: Object.fromEntries(PCTS.filter(([k]) => pct[k].trim() !== "").map(([k]) => [k, Number(pct[k]) / 100])),
      drum_per_km: drum.trim() === "" ? null : drum,
    });
    setMsg(res.success ? { ok: true, text: "Saved. Click Run draft costing to recost." } : { ok: false, text: res.error ?? "Save failed" });
    setSaving(false);
  };

  return (
    <div className="rounded-control border border-line bg-surface p-4">
      <div className="mb-2 text-body font-semibold">IT{String(n + 1).padStart(3, "0")} · {item.erp_item ?? "-"} <span className="font-normal text-ink-2">({item.unit ?? "?"})</span></div>
      {!t?.layers.length && (item.listed.length
        ? <p role="status" className="mb-2 text-label text-good">Layer weights from the Circulars price list. The run uses them; Save only to change them.</p>
        : <p role="status" className="mb-2 text-label text-critical">This item has no weights in the Circulars price list (and the run falls back to its non-chain BOM, if set). Enter the layer weights, or add them to the price list.</p>)}
      <div className="flex flex-wrap gap-6">
        <fieldset>
          <legend className="mb-1 text-label font-medium text-ink-2">Layer weights (kg per km) – replace the non-chain BOM when filled</legend>
          {layers.map((l, i) => (
            <div key={i} className="mb-1 flex gap-2">
              <Input className="w-72" list="daily-rm-rates" placeholder="RM (DAILY RM RATES name)" aria-label={`Layer ${i + 1} RM`} value={l.rm_name}
                onChange={(e) => setLayers((ls) => ls.map((x, j) => (j === i ? { ...x, rm_name: e.target.value } : x)))} />
              <Input className="w-28 text-right" inputMode="decimal" placeholder="kg/km" aria-label={`Layer ${i + 1} kg per km`} value={l.kg}
                onChange={(e) => setLayers((ls) => ls.map((x, j) => (j === i ? { ...x, kg: e.target.value } : x)))} />
              <Button variant="quiet" aria-label={`Remove layer ${i + 1}`} onClick={() => setLayers((ls) => ls.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <Button variant="quiet" onClick={() => setLayers((ls) => [...ls, { rm_name: "", kg: "" }])}>+ layer</Button>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-label font-medium text-ink-2">% (blank = item list value)</legend>
          <div className="grid grid-cols-3 gap-2">
            {PCTS.map(([k, label]) => (
              <Field key={k} label={label}>
                <Input className="w-28 text-right" inputMode="decimal" value={pct[k]} placeholder={item.list_pct[k] == null ? "blank" : toPct(item.list_pct[k])}
                  onChange={(e) => setPct((p) => ({ ...p, [k]: e.target.value }))} />
              </Field>
            ))}
          </div>
          <div className="mt-2">
            <Field label="Drum cost per km (Rs, blank = STD DRUM calculation)">
              <Input className="w-36 text-right" inputMode="decimal" value={drum} onChange={(e) => setDrum(e.target.value)} />
            </Field>
          </div>
        </fieldset>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="primary" loading={saving} onClick={save}>{saving ? "Saving..." : "Save inputs"}</Button>
        <Note msg={msg} />
        {t?.updated_by && <span className="text-caption text-ink-2">last saved by {t.updated_by}</span>}
      </div>
    </div>
  );
}

export function CostingInputsForm({ docket, items, rmNames }: { docket: string; items: CostingInputItem[]; rmNames: string[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-3">
      <datalist id="daily-rm-rates">{rmNames.map((r) => <option key={r} value={r} />)}</datalist>
      {items.map((it, n) => <ItemForm key={it.id} docket={docket} item={it} n={n} />)}
    </div>
  );
}
