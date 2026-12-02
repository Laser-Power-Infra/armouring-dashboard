import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { dbFor } from "@/lib/db";
import { latestRules } from "@/lib/cards/rules";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { editCard1Rules } from "./actions";
import { plantOf } from "@/lib/plant-request";

// The MD's Card 1 rules (guide v4): read by everyone, changed by the MD only. Every change is a new version with
// who, when and why; old values stay in the history. The same edits are MCP tools (lib/mcp/server.ts).
export const instant = false;

export default async function Card1RulesPage({ params, searchParams }: PageProps<"/[plant]/cards/rules">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [sp, session, cur, history] = await Promise.all([searchParams, auth(), latestRules(db), db.card1Rules.findMany({ orderBy: { version: "desc" }, take: 30, select: { version: true, by: true, why: true, at: true, changes: true } })]);
  const isMd = session?.user?.role === "admin";
  const machines = cur.rules.machines.map((m) => m.machine);
  const why = <Field label="Why (MD's reason)"><Input name="why" required maxLength={1000} /></Field>;
  const machineSelect = (only?: string[]) => (
    <Field label="Machine">
      <Select name="machine" required>{(only ?? machines).map((m) => <option key={m}>{m}</option>)}</Select>
    </Field>
  );
  const form = (op: string, title: string, children: React.ReactNode) => (
    <form action={editCard1Rules} className="flex flex-col gap-3 rounded-control border border-line bg-surface p-4">
      <input type="hidden" name="op" value={op} />
      <h2 className="text-body font-semibold">{title}</h2>
      {children}
      {why}
      <Button type="submit" variant="primary">Save as version {cur.version + 1}</Button>
    </form>
  );
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-title font-semibold">Card 1 rules</h1>
        <span className="text-label text-ink-2">Version {cur.version} · {cur.by} · {cur.at.toISOString().slice(0, 16).replace("T", " ")} UTC · {cur.why}</span>
        <Link href={`/${plant}/cards/production`} className={buttonClass("secondary", "ml-auto")}>Back to the production card</Link>
      </div>
      {typeof sp.ok === "string" && <p role="status" className="text-label text-ink">Saved as version {sp.ok}. It takes effect on the next card made (Regenerate).</p>}
      {typeof sp.err === "string" && <p role="alert" className="text-label text-critical">{sp.err}</p>}
      {isMd ? (
        <div className="grid gap-4 md:grid-cols-2">
          {form("value", "Change a value (rate, limit, text)", <>
            <Field label="Path, e.g. acsr.2.rate or limits.horizonDays"><Input name="path" required /></Field>
            <Field label="New value (number, true / false, text, or a JSON list)"><Input name="value" required /></Field>
          </>)}
          {form("run", "Set a machine's run order", <>
            {machineSelect()}
            <Field label="Orders in run order (full or last 3 digits, comma separated)"><Input name="orders" /></Field>
          </>)}
          {form("decision", "Set an order decision", <>
            <Field label="Production order, e.g. P726Y-00203"><Input name="order" required /></Field>
            <Field label="Plan it"><Select name="plan"><option value="no">No – not planned</option><option value="yes">Yes</option></Select></Field>
            <Field label="Reason shown on the card"><Input name="reason" required maxLength={500} /></Field>
          </>)}
          {form("orders", "Change a machine's order list", <>
            {machineSelect(["Extruder 51", "Extruder 35", ...cur.rules.conductorRoute.filter((c) => c.orders).map((c) => c.machine).filter((m, i, a) => a.indexOf(m) === i && a.lastIndexOf(m) === i)])}
            <Field label="Orders (full or last 3 digits, comma separated)"><Input name="orders" /></Field>
          </>)}
        </div>
      ) : (
        <p className="text-label text-ink-2">Only the MD can change these rules.</p>
      )}
      <h2 className="text-body font-semibold">Changes</h2>
      <table className="w-full text-label">
        <thead><tr className="text-left text-ink-2"><th className="p-1">Version</th><th className="p-1">When (UTC)</th><th className="p-1">By</th><th className="p-1">Why</th><th className="p-1">What changed</th></tr></thead>
        <tbody>
          {history.map((h) => (
            <tr key={h.version} className="border-t border-line align-top">
              <td className="p-1">{h.version}</td>
              <td className="p-1 whitespace-nowrap">{h.at.toISOString().slice(0, 16).replace("T", " ")}</td>
              <td className="p-1">{h.by}</td>
              <td className="p-1">{h.why}</td>
              <td className="p-1 font-mono text-caption">{(h.changes as { path: string; old: unknown; new: unknown }[]).map((c) => `${c.path}: ${JSON.stringify(c.old)} → ${JSON.stringify(c.new)}`).join("\n") || "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className="text-body font-semibold">Rules in force (version {cur.version})</h2>
      <pre className="overflow-x-auto rounded-control border border-line bg-surface p-3 text-caption">{JSON.stringify(cur.rules, null, 1)}</pre>
    </main>
  );
}
