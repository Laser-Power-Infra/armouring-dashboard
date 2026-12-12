"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { addRequisition, decideRequisition, draftRequisition, saveSettings, saveVendorRule, type ReqForm, type RuleForm, type SettingsForm } from "./actions";

/** Error / done line under a form or a row action. */
function Said({ error, done }: { error: string | null; done?: string | null }) {
  if (error)
    return (
      <span role="alert" className="text-label text-critical">
        {error}
      </span>
    );
  return done ? (
    <span role="status" className="text-label text-good">
      {done}
    </span>
  ) : null;
}

/** A small form: fields, one submit button, the answer of the action. */
function useForm<T extends Record<string, string>>(start: T, save: (f: T) => Promise<string | null>, doneText: string) {
  const [f, setF] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const set = (patch: Partial<T>) => (setF((x) => ({ ...x, ...patch })), setError(null), setDone(null));
  const submit = () =>
    go(async () => {
      const why = await save(f);
      if (why) return setError(why);
      setDone(doneText);
    });
  return { f, set, submit, pending, error, done, reset: () => setF(start) };
}

function Form({ onSubmit, children, button, pending, error, done }: { onSubmit: () => void; children: ReactNode; button: string; pending: boolean; error: string | null; done: string | null }) {
  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={pending}>
          {button}
        </Button>
        <Said error={error} done={done} />
      </div>
    </form>
  );
}

/** Raise a requisition at this plant. The item is matched to the item master (flanges by diameter × thickness × C). */
export function NewRequisition({ items }: { items: string[] }) {
  const empty: ReqForm = { item: "", qty: "", mcNo: "", remarks: "" };
  const x = useForm(empty, addRequisition, "Requisition raised. It shows in the list below, plan-backed or extra.");
  return (
    <Form onSubmit={x.submit} button="Raise requisition" pending={x.pending} error={x.error} done={x.done}>
      <Field label="Item (flange or batten size)">
        <Input value={x.f.item} onChange={(e) => x.set({ item: e.target.value })} list="dp-items" required placeholder="e.g. WOODEN FLANGE 43 X 2.25 X C13" />
        <datalist id="dp-items">
          {items.map((i) => (
            <option key={i} value={i} />
          ))}
        </datalist>
      </Field>
      <Field label="Quantity">
        <Input type="number" min="0" step="any" value={x.f.qty} onChange={(e) => x.set({ qty: e.target.value })} required inputMode="decimal" />
      </Field>
      <Field label="MC no (optional)">
        <Input value={x.f.mcNo} onChange={(e) => x.set({ mcNo: e.target.value })} />
      </Field>
      <Field label="Remarks (optional)">
        <Input value={x.f.remarks} onChange={(e) => x.set({ remarks: e.target.value })} maxLength={500} />
      </Field>
    </Form>
  );
}

/** The flange board with "Draft requisition" on rows that still have something to arrange. */
export function BoardTable({ table, signedIn }: { table: ServerDataTableProps; signedIn: boolean }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={
        signedIn
          ? {
              header: "",
              width: 170,
              cell: (r) => (Number(r.purchase) > 0 ? <DraftButton code={String(r.code)} qty={Number(r.purchase)} /> : null),
            }
          : undefined
      }
    />
  );
}

function DraftButton({ code, qty }: { code: string; qty: number }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, go] = useTransition();
  if (done) return <Said error={null} done="Drafted" />;
  return (
    <span className="flex flex-col gap-1">
      <Button loading={pending} onClick={() => go(async () => { const why = await draftRequisition(code); setError(why); setDone(!why); })}>
        {`Draft ${qty}`}
      </Button>
      <Said error={error} />
    </span>
  );
}

/** Requisitions with Approve / Cancel for the approvers on open rows; an extra row asks for a reason first. */
export function RequisitionTable({ table, approver }: { table: ServerDataTableProps; approver: boolean }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={
        approver
          ? {
              header: "",
              width: 260,
              cell: (r) => (r.status !== "CLOSED" && r.approval !== "CANCELLED" ? <Decide reqNo={Number(r.reqNo)} extra={r.check === "Extra" || r.check === "No card need" || r.check === "Item not matched"} approved={r.approval === "APPROVED"} /> : null),
            }
          : undefined
      }
    />
  );
}

function Decide({ reqNo, extra, approved }: { reqNo: number; extra: boolean; approved: boolean }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const act = (d: "APPROVED" | "CANCELLED") => go(async () => setError(await decideRequisition(reqNo, d, reason)));
  return (
    <span className="flex flex-col gap-1">
      {extra && !approved && <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (above plan)" aria-label={`Reason for requisition ${reqNo}`} />}
      <span className="flex items-center gap-2">
        {!approved && (
          <Button variant="primary" loading={pending} onClick={() => act("APPROVED")}>
            Approve
          </Button>
        )}
        <Button variant="quiet" disabled={pending} onClick={() => act("CANCELLED")}>
          Cancel
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

/** One row of the vendor / delivery-time master: per vendor, item group (or item code) and plant. */
export function VendorRuleForm() {
  const empty: RuleForm = { vendor: "", itemGroup: "flange", plant: "kgp", priority: "1", speed: "", leadDays: "", perQty: "", capPerDay: "", moq: "", moqUnit: "", note: "" };
  const x = useForm(empty, saveVendorRule, "Saved. Delivery times on the board use it from now on.");
  return (
    <Form onSubmit={x.submit} button="Save vendor row" pending={x.pending} error={x.error} done={x.done}>
      <Field label="Vendor">
        <Input value={x.f.vendor} onChange={(e) => x.set({ vendor: e.target.value })} required placeholder="e.g. Jay Maa Kali" />
      </Field>
      <Field label="Item group or item code">
        <Input value={x.f.itemGroup} onChange={(e) => x.set({ itemGroup: e.target.value })} required list="dp-groups" />
        <datalist id="dp-groups">
          {["flange", "inner_batten", "outer_batten", "gutka", "tie_rod", "bush_plate"].map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </Field>
      <Field label="Plant">
        <Select value={x.f.plant} onChange={(e) => x.set({ plant: e.target.value })} className="w-full">
          <option value="kgp">Kharagpur</option>
          <option value="dhulagori">Poly Park</option>
        </Select>
      </Field>
      <Field label="Priority (1 = first)">
        <Input type="number" min="1" value={x.f.priority} onChange={(e) => x.set({ priority: e.target.value })} />
      </Field>
      <Field label="Delivery days">
        <Input type="number" min="0" step="any" value={x.f.leadDays} onChange={(e) => x.set({ leadDays: e.target.value })} placeholder="blank = default" />
      </Field>
      <Field label="per quantity (blank = flat)">
        <Input type="number" min="0" step="any" value={x.f.perQty} onChange={(e) => x.set({ perQty: e.target.value })} placeholder="e.g. 100" />
      </Field>
      <Field label="Speed">
        <Select value={x.f.speed} onChange={(e) => x.set({ speed: e.target.value })} className="w-full">
          <option value="">–</option>
          <option value="fast">fast</option>
          <option value="slow">slow</option>
        </Select>
      </Field>
      <Field label="Capacity per day">
        <Input type="number" min="0" step="any" value={x.f.capPerDay} onChange={(e) => x.set({ capPerDay: e.target.value })} />
      </Field>
      <Field label="MOQ">
        <Input type="number" min="0" step="any" value={x.f.moq} onChange={(e) => x.set({ moq: e.target.value })} />
      </Field>
      <Field label="MOQ unit">
        <Input value={x.f.moqUnit} onChange={(e) => x.set({ moqUnit: e.target.value })} placeholder="NO / CFT" />
      </Field>
      <Field label="Note">
        <Input value={x.f.note} onChange={(e) => x.set({ note: e.target.value })} maxLength={300} />
      </Field>
    </Form>
  );
}

/** The drum purchase settings. */
export function SettingsEditor({ start }: { start: SettingsForm }) {
  const x = useForm(start, saveSettings, "Settings saved.");
  const num = (k: keyof SettingsForm, label: string) => (
    <Field label={label}>
      <Input type="number" min="0" step="any" value={x.f[k]} onChange={(e) => x.set({ [k]: e.target.value } as Partial<SettingsForm>)} required />
    </Field>
  );
  return (
    <Form onSubmit={x.submit} button="Save settings" pending={x.pending} error={x.error} done={x.done}>
      {num("readyByCableDays", "Drum ready: days before outer sheath")}
      {num("readyByRaccoonDays", "ACSR Raccoon: days before run")}
      {num("battenCftPerDay", "Outer batten fitting: CFT per day")}
      {num("receiveDays", "Receiving buffer days")}
      {num("assemblyKgp", "Drum assembly days – Kharagpur")}
      {num("assemblyPp", "Drum assembly days – Poly Park")}
      {num("flangeDays", "Default flange delivery: days")}
      <Field label="… per quantity (blank = flat)">
        <Input type="number" min="0" step="any" value={x.f.flangePerQty} onChange={(e) => x.set({ flangePerQty: e.target.value })} />
      </Field>
      {num("graceDays", "Grace days on every delivery")}
      <Field label="Approvers (emails)">
        <Input value={x.f.approvers} onChange={(e) => x.set({ approvers: e.target.value })} placeholder="sanjay@…, sambhu@laserpowerinfra.com" />
      </Field>
    </Form>
  );
}
