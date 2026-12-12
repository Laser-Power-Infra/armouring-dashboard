import { connection } from "next/server";
import Link from "next/link";
import { FlowPage } from "@/components/flow/page";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { plantToday } from "@/lib/club/load";
import { db } from "@/lib/db";
import { addDays } from "@/lib/tender/pv";
import { calculation, decide, itemMix, mixMove, type Quote, type Rules } from "@/lib/tender/price-move";
import { priceMoveView } from "@/lib/tender/price-move-data";
import { tenderPage } from "@/lib/tender/pages";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { addQuoteAction, decideDraftAction, saveRulesAction, saveSettingsAction } from "./actions";
import { QuotesTable } from "./_quotes-table";
import { PATH } from "./shared";

// Quotation and Cost > Price-move trigger, ported from laser-tender app/quotations/price-move/page.tsx (eeec942).
// Any signed-in reader opens a quotation (?id=) to see the full calculation; nothing is sent to them.
export const metadata = { title: "Price-move trigger" };
export const instant = false;

const n2 = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));
const pctText = (m: number | null) => (m == null ? "" : `${m >= 0 ? "+" : ""}${(m * 100).toFixed(2)}%`);
const dmy = (d: string) => d.split("-").reverse().join("-");
const pctOf = (f: number) => Math.round(f * 10000) / 100;
const row = "flex flex-wrap items-end gap-3";

export default async function PriceMovePage({ searchParams }: { searchParams: Promise<{ id?: string; error?: string; ok?: string }> }) {
  await connection();
  const sp = await searchParams;
  const user = await requireFlowUser(PATH);
  const admin = user.role === "admin";
  const page = tenderPage("quotation", "price-move");
  const today = plantToday();
  const { settings, rules, quotes, drafts, al, alDate, alError } = await priceMoveView(today);
  const picked = quotes.find((q) => String(q.id) === sp.id);
  const table = await tableProps({ name: "tq-price-move", machineCode: "FLOW", plant: "kgp" });

  return (
    <FlowFrame>
      <FlowPage title={page?.label ?? "Price-move trigger"} subtitle={page?.summary}>
        {sp.error && <p role="alert" className="rounded-control border border-critical px-3 py-2 text-label text-critical">{sp.error}</p>}
        {sp.ok && <p role="status" className="rounded-control border border-line px-3 py-2 text-label">{sp.ok}</p>}

        {/* laser page.tsx:56-85 */}
        <section className="space-y-2 text-body">
          <p>
            Aluminium price now: <b>{al == null ? "not available" : `Rs ${n2(al)}/kg (${dmy(alDate)})`}</b>
            {alError && <span className="text-critical"> ({alError})</span>}. Rules: rise of {pctOf(rules.trigger)}% or more withdraws and re-quotes; fall of {pctOf(rules.trigger)}% or more offers{" "}
            {pctOf(rules.discountShare)}% of the fall ({pctOf(1 - rules.discountShare)}% kept for negotiation); Firm quotations only, within validity and within {rules.lifeMonths} month(s) of the first
            quotation; a quotation stops once an ERP contract exists against its number. Mails go to the party, account holder{rules.cc ? ` and ${rules.cc}` : ""} in CC.{" "}
            <b>{rules.autoSend ? "Auto-send is ON: mails go without approval." : "Mails are drafts until an admin approves them."}</b>
          </p>
          <p className="text-label text-ink-2">
            Price:{" "}
            <a href={settings.sheetUrl} target="_blank" rel="noreferrer" className="text-primary underline">
              sheet
            </a>
            , tab {settings.tab}, column {settings.column}, newest dated row. Rate change per km = aluminium change (Rs/kg) × BOM aluminium kg/km × (1 + extra consumption + MFG + PROF) × (1 + Intt + Insp + TTR),
            starting from the last offer.
          </p>
        </section>

        {admin && (
          <Panel title="Settings" subtitle="Admin only. Where the aluminium price is read, and the trigger rules.">
            <div className="space-y-4">
              <form action={saveSettingsAction} className={row}>
                <Field label="Price sheet link"><Input name="sheet_url" defaultValue={settings.sheetUrl} required className="sm:w-[420px]" /></Field>
                <Field label="Tab"><Input name="tab" defaultValue={settings.tab} required /></Field>
                <Field label="Column"><Input name="column" defaultValue={settings.column} required /></Field>
                <button type="submit" className={buttonClass()}>Save price sheet</button>
              </form>
              <form action={saveRulesAction} className={row}>
                <Field label="Trigger %"><Input name="trigger" type="number" step="any" min="0" defaultValue={pctOf(rules.trigger)} required className="w-24" /></Field>
                <Field label="Discount share % of a fall"><Input name="discount_share" type="number" step="any" min="0" max="100" defaultValue={pctOf(rules.discountShare)} required className="w-24" /></Field>
                <Field label="Life cycle (months)"><Input name="life_months" type="number" step="1" min="1" defaultValue={rules.lifeMonths} required className="w-24" /></Field>
                <Field label="Always CC"><Input name="cc" defaultValue={rules.cc} placeholder="name@laserpowerinfra.com" className="sm:w-64" /></Field>
                <Checkbox name="auto_send" defaultChecked={rules.autoSend} label="Auto-send (no approval)" />
                <button type="submit" className={buttonClass()}>Save rules</button>
              </form>
            </div>
          </Panel>
        )}

        {/* laser page.tsx:87-106 */}
        {drafts.length > 0 && (
          <Panel title={`Drafts waiting for approval (${drafts.length})`}>
            <div className="space-y-2">
              {drafts.map((d) => (
                <details key={d.id} className="rounded-panel border border-line-2 p-3 text-label">
                  <summary className="cursor-pointer">
                    {d.kind === "RISE" ? "Withdraw and re-quote" : "Discount"}: quotation {d.quotation_no} ({d.party_name}), aluminium {d.move_pct >= 0 ? "+" : ""}
                    {n2(d.move_pct)}% at Rs {n2(d.al_now)}/kg (today {al == null ? "not available" : `Rs ${n2(al)}/kg`}), drafted {d.at.slice(0, 16)}
                  </summary>
                  {d.mails.map((m) => (
                    <pre key={m.ref} className="mt-2 whitespace-pre-wrap rounded-control border border-line p-2 font-sans">{`To: ${m.to}\nCc: ${m.cc}\nSubject: ${m.subject}\n\n${m.body}`}</pre>
                  ))}
                  {admin ? (
                    <form action={decideDraftAction} className="mt-2 flex gap-2">
                      <input type="hidden" name="event_id" value={d.id} />
                      <button type="submit" name="decision" value="approve" className={buttonClass("primary")}>Approve and send</button>
                      <button type="submit" name="decision" value="reject" className={buttonClass()}>Reject</button>
                    </form>
                  ) : (
                    <p className="mt-2 text-caption text-ink-2">An admin approves or rejects this draft.</p>
                  )}
                </details>
              ))}
            </div>
          </Panel>
        )}

        {picked && <Query q={picked} al={al} today={today} rules={rules} />}

        <QuotesTable props={table} />

        <AddForm today={today} />
      </FlowPage>
    </FlowFrame>
  );
}

/** The on-demand query (section 7). laser page.tsx:127-157; the key-value list is record fields, the mix and the log the shared table. */
async function Query({ q, al, today, rules }: { q: Quote; al: number | null; today: string; rules: Rules }) {
  const c = calculation(q, al, rules.lifeMonths), d = al == null ? null : decide(q, al, today, rules);
  const mm = mixMove(await itemMix(db, q.erp_code, q.bom_id, q.quote_date, today));
  const fields: [string, string][] = [
    ["Quotation no.", q.quotation_no], ["Party", `${q.party_name} (${q.party_email})`], ["Item", `${q.item}, ${n2(q.quantity)} ${q.unit ?? ""}`], ["Account holder", `${q.account_name} (${q.account_email})`],
    ["Price basis", q.price_basis], ["Revision", `${q.rev} dated ${dmy(q.quote_date)}, valid till ${dmy(q.validity_date)}`],
    ["Life cycle", `${dmy(q.first_quote_date)} to ${dmy(c.lifeCycleEnd)}`], ["Quoted rate (per km)", n2(q.quoted_rate)], ["ERP item", `${q.erp_code ?? "-"}${q.bom_id ? ` (BOM ${q.bom_id})` : " (price list)"}: aluminium ${n2(q.al_qty_per_unit)} kg/km`],
    ["Markup factor", `${q.markup_factor.toFixed(4)} (rate moves Rs ${n2(c.perRupee)}/km per Rs 1/kg of aluminium)`],
    ["Base price (aluminium)", n2(c.basePrice)], ["Current price (aluminium)", c.currentPrice == null ? "not available" : n2(c.currentPrice)],
    ["Price moved", `${pctText(c.move)}${c.rateChangeNow == null ? "" : ` (rate effect Rs ${n2(c.rateChangeNow)}/km)`}`], ["Status", q.closed_reason ? `closed: ${q.closed_reason}` : "open"],
    ["Discount already offered", n2(c.discountOffered)], ["Left for negotiation", n2(c.leftForNegotiation)], ["Net rate after discount", n2(c.netRate)],
    ["Next run", d == null ? "" : d.kind === "NONE" ? `nothing: ${d.reason}` : d.kind === "RISE" ? `withdraw and re-quote at ${n2(d.newRate)}` : `offer a further ${n2(d.discountNow)}`],
  ];
  return (
    <Panel title={`Quotation ${q.id}: full calculation`} aside={<Link href={PATH} className={buttonClass("quiet")}>Close</Link>}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-label sm:grid-cols-[max-content_1fr]">
        {fields.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-medium text-ink-2">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 space-y-4">
        <p className="text-label text-ink-2">
          RM mix since {dmy(q.quote_date)}: <b>{mm == null ? "no rates" : pctText(mm)}</b>. Shown only: the trigger runs on aluminium. Rates from the costing&apos;s rate tab (synced copy); a line with no rate is
          left out of the total.
        </p>
        <ServerTable name="tq-price-move-mix" machineCode="FLOW" plant="kgp" scopeKey={String(q.id)} />
        <ServerTable name="tq-price-move-events" machineCode="FLOW" plant="kgp" scopeKey={String(q.id)} />
      </div>
    </Panel>
  );
}

/** laser page.tsx:159-195 */
function AddForm({ today }: { today: string }) {
  const f = (name: string, label: string, type = "text", extra: Record<string, unknown> = {}) => (
    <Field key={name} label={label}>
      <Input name={name} type={type} {...extra} />
    </Field>
  );
  const num = { step: "any", min: "0", required: true };
  return (
    <Panel title="Add a quotation" subtitle="One line per item. The aluminium kg/km comes from the Circulars price list (as the costing), else from the BOM id; the aluminium price at quoting from the rate sheet for the quotation date. Markups as in the costing sheet (blank = 0).">
      <form action={addQuoteAction} className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] items-end gap-3">
        {f("quotation_no", "ERP quotation no.", "text", { required: true })}
        {f("docket_no", "Docket no.")}
        {f("party_name", "Party name", "text", { required: true })}
        {f("party_email", "Party email", "email", { required: true })}
        {f("item", "Item", "text", { required: true })}
        {f("erp_code", "ERP item code", "text", { required: true, placeholder: "FA2900035" })}
        {f("bom_id", "BOM id (only if the item has no price-list weights)", "text", { placeholder: "U1-C0003-3626" })}
        {f("quantity", "Quantity (km)", "number", num)}
        {f("quoted_rate", "Quoted rate per km (last offer)", "number", num)}
        {f("quote_date", "Quotation date", "date", { required: true, defaultValue: today })}
        {f("validity_date", "Valid till (enquiry's validity, else 7 days)", "date", { required: true, defaultValue: addDays(today, 7) })}
        {f("extra", "Extra consumption %", "number", { step: "any", min: "0" })}
        {f("mfg", "MFG %", "number", { step: "any", min: "0", required: true })}
        {f("prof", "PROF %", "number", { step: "any", min: "0" })}
        {f("intt", "Intt %", "number", { step: "any", min: "0" })}
        {f("insp", "Insp %", "number", { step: "any", min: "0" })}
        {f("ttr", "TTR %", "number", { step: "any", min: "0" })}
        <Field label="Price basis">
          <Select name="price_basis" defaultValue="FIRM">
            <option value="FIRM">Firm</option>
            <option value="VARIABLE">Variable (PV): needs a base date in the docket, else Firm</option>
          </Select>
        </Field>
        {f("account_name", "Account holder name", "text", { required: true })}
        {f("account_email", "Account holder email", "email", { required: true })}
        <button type="submit" className={buttonClass("primary")}>Add quotation</button>
      </form>
    </Panel>
  );
}
