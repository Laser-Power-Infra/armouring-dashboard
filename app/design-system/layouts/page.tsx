import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, FileText, Gavel } from "lucide-react";
import { auth } from "@/auth";
import { MainNav } from "@/components/dash/main-nav";
import { InnerTabs, LinkSwitch } from "@/components/flow/page";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Accordion } from "@/components/ui/accordion";
import { pageClass, PageHeader } from "@/components/ui/page-header";
import { SettingsSheet } from "@/components/ui/sheet";
import { Stat, Stats } from "@/components/ui/stat";
import { fullAccess } from "@/lib/access/roles";
import { countOf } from "./_data";
import { DemoTable, FiguresAndTable, type Figure } from "./_parts";

export const metadata = { title: "Page layouts" };
export const instant = false;

// The app's page layouts (hard rule, user 25-Dec-26; CLAUDE.md, AGENTS.md), one view each, on made-up data. A new page copies the one it needs.
const VIEWS = [
  { id: "figures", label: "Figures and table", from: "Marketing, Offers to raise, Ordered items, Sales contract" },
  { id: "form", label: "Form and table", from: "Price move, Payment follow-up, Machines" },
  { id: "many", label: "Many figures", from: "Distribution projects (12 figures)" },
  { id: "filters", label: "Tabs and filter rows", from: "Business Flow: Tenders, Quotations, Response time" },
  { id: "record", label: "One record", from: "Factory order, Ordered item, Bill, Tender, Docket" },
  { id: "queue", label: "Decision and table", from: "Marketing bid decisions, Price move drafts" },
  { id: "overview", label: "Long dashboard", from: "Business Flow home, Factory home, Club & Run" },
  { id: "entry", label: "Entry form page", from: "Edit docket, Plan vs actual, Cut-section lot" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const FIGURES: Figure[] = [
  { label: "Open orders", value: countOf("Open"), status: "Open" },
  { label: "Late", value: countOf("Late"), tone: "critical", status: "Late", note: "Past the customer's date and not dispatched." },
  { label: "Waiting for feed or drum", value: countOf("Waiting"), tone: "warning", status: "Waiting" },
  { label: "Cable left", value: "212.4", unit: "km" },
  { label: "Order value", value: "48.20", unit: "₹ Cr", note: "Without GST. Variable-price lines at today's rate." },
  { label: "Without an owner", value: "14", tone: "warning" },
];
const MORE: Figure[] = [
  { label: "Net investment", value: "To confirm", note: "Formula to confirm. No figure is put in its place." },
  { label: "Retention receivable", value: "9.15", unit: "₹ Cr", note: "Interim 3.10, final 4.75, erection-final 1.30." },
  { label: "Received, last 30 days", value: "6.42", unit: "₹ Cr", note: "Today 0.18, this month 5.90." },
  { label: "Balance to bill", value: "31.70", unit: "₹ Cr" },
  { label: "Unallocated balance", value: "1.05", unit: "₹ Cr", note: "Received, not yet matched to bills." },
  { label: "Paid to contractors", value: "22.36", unit: "₹ Cr", note: "Life to date." },
];
const FACTS: Figure[] = [
  { label: "Stage", value: "Armouring" }, { label: "Left", value: "4.20", unit: "km" }, { label: "Size", value: "240", unit: "sq mm" },
  { label: "Cores", value: "3" }, { label: "Insulation", value: "XLPE" }, { label: "Lot", value: "LOT-07" },
];
const STAGES = [
  { label: "Tenders", n: "128", sub: "₹ 310 Cr", late: 4 }, { label: "Enquiries", n: "342", sub: "1,840 km", late: 11 },
  { label: "Quotations", n: "96", sub: "₹ 142 Cr", late: 0 }, { label: "Contracts", n: "57", sub: "₹ 88 Cr", late: 2 },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function LayoutsPage({ searchParams }: PageProps<"/design-system/layouts">) {
  await connection();
  // As /design-system: open while developing, only an admin in production.
  if (process.env.NODE_ENV === "production" && !fullAccess((await auth())?.user?.role)) notFound();
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.id === one(sp.view)) ?? VIEWS[0];
  const tab = one(sp.tab) ?? "";
  const link = (o: { tab: string }) => `?${new URLSearchParams({ view: view.id, ...(o.tab ? { tab: o.tab } : {}) })}`;

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <MainNav plant="kgp" sideItems={VIEWS.map((v) => ({ label: v.label, path: "/design-system/layouts", href: `/design-system/layouts?view=${v.id}`, icon: "layers", current: v.id === view.id }))} />
      </header>
      <main className={pageClass}>
        <PageHeader
          title={view.id === "record" ? "Order S-1007" : view.label}
          subtitle={`Used by: ${view.from}. All data is made up.`}
          updated="25 Dec, 09:10"
          actions={view.id === "form" && (
            <SettingsSheet title="Rules">
              <p className="text-md text-ink-2">Setup that is changed rarely stays behind this button, as on Offers to raise.</p>
              <Field label="Trigger %"><Input type="number" defaultValue="3" /></Field>
            </SettingsSheet>
          )}
        />
        <Body view={view.id} tab={tab} link={link} />
      </main>
    </>
  );
}

function Body({ view, tab, link }: { view: View; tab: string; link: (o: { tab: string }) => string }) {
  switch (view) {
    case "figures":
      return <FiguresAndTable items={FIGURES} />;
    case "many":
      return <FiguresAndTable items={FIGURES} more={MORE} />;
    case "form":
      return (
        <>
          <Accordion title="Add a quotation" hint="One line per item">
            <form className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] items-end gap-3">
              {["Quotation no.", "Party name", "Party email", "Item", "ERP item code", "Quantity (km)", "Quoted rate per km"].map((l) => <Field key={l} label={l}><Input /></Field>)}
              <Field label="Price basis"><Select className="w-full"><option>Firm</option><option>Variable</option></Select></Field>
              <Button variant="primary">Add quotation</Button>
            </form>
          </Accordion>
          <DemoTable />
        </>
      );
    case "filters": {
      const tabs = [{ id: "all", label: "All (180)" }, { id: "allocated", label: "Allocated (96)" }, { id: "pending", label: "Quotation pending (31)" }];
      const at = tabs.find((t) => t.id === tab)?.id ?? "all";
      return (
        <>
          <Stats>{FIGURES.map(({ label, value, unit, note, tone }) => <Stat key={label} {...{ label, value, unit, note, tone }} />)}</Stats>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <InnerTabs label="Lists" tabs={tabs} current={at} href={(t) => link({ tab: t.id })} />
            <LinkSwitch label="Period" current="12m" options={[["3m", "3 months"], ["12m", "12 months"], ["all", "All"]].map(([value, label]) => ({ value, label, href: link({ tab: at }) }))} />
          </div>
          <DemoTable key={at} />
        </>
      );
    }
    case "record": {
      const tabs = [{ id: "stage", label: "Stage entries" }, { id: "contract", label: "Ordered for" }, { id: "coils", label: "Steel coils" }, { id: "drawings", label: "Drawings" }];
      const at = tabs.find((t) => t.id === tab)?.id ?? "stage";
      return (
        <>
          <p className="text-md text-ink-2">Eastern Grid Corp · 3C x 240 sqmm XLPE</p>
          <Stats>{FACTS.map((f) => <Stat key={f.label} {...f} />)}</Stats>
          <InnerTabs label="Tables" tabs={tabs} current={at} href={(t) => link({ tab: t.id })} />
          <DemoTable key={at} only={24} />
        </>
      );
    }
    case "queue":
      return (
        <>
          <Accordion icon={<Gavel className="size-4" aria-hidden />} title="Bid decisions" badge={<Badge tone="warning">3 waiting</Badge>} hint="Next: T-204, Coastal Rail Projects, last date 29 Dec">
            <div className="space-y-3">
              <p className="flex flex-wrap items-center gap-2 text-md">
                <span className="font-semibold">T-204</span> Coastal Rail Projects, 33 kV cable supply
                <Badge tone="good">Proposed: Bid</Badge>
                <span className="text-ink-2">Last date 29 Dec · EMD ₹ 4,50,000 · QR fit: full</span>
              </p>
              <form className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 basis-64"><Field label="Note"><Input /></Field></div>
                <Button variant="primary">Approve</Button><Button>Reject</Button><Button>Hold</Button>
              </form>
            </div>
          </Accordion>
          <DemoTable />
        </>
      );
    case "overview": {
      // The table gets a tab of its own instead of the space left under the blocks (Club & Run today).
      const tabs = [{ id: "overview", label: "Overview" }, { id: "orders", label: "Orders" }];
      const at = tabs.find((t) => t.id === tab)?.id ?? "overview";
      const row = <InnerTabs label="Sections" tabs={tabs} current={at} href={(t) => link({ tab: t.id })} />;
      if (at === "orders") return <>{row}<DemoTable /></>;
      return (
        <>
          {row}
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {STAGES.map((s, i) => (
              <li key={s.label}>
                <Link href={link({ tab: "" })} className="flex h-full items-center gap-3 rounded-panel border border-line-2 bg-surface px-3 py-2.5 hover:border-accent">
                  <span className="num inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-ink">{i}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink-2">{s.label}</span>
                    <span className="num text-title">{s.n}</span> <span className="num text-xs text-ink-2">{s.sub}</span>
                  </span>
                  {s.late > 0 && <Badge tone="critical">{s.late} late</Badge>}
                  <ArrowRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
          <Stats>{MORE.map((f) => <Stat key={f.label} {...f} />)}</Stats>
          <div className="grid gap-2 lg:grid-cols-2">
            {[["Needs action", ["11 enquiries late to quote", "4 tenders close this week", "2 contracts without a BOM"]], ["Moved today", ["LOT-07 started armouring", "3 quotations sent", "₹ 0.18 Cr received"]]].map(([title, lines]) => (
              <section key={title as string} className="rounded-panel border border-line-2 bg-surface">
                <h2 className="border-b border-line-2 px-3 py-2 text-md font-semibold">{title}</h2>
                <ul className="divide-y divide-line-2 text-md">{(lines as string[]).map((l) => <li key={l} className="px-3 py-2">{l}</li>)}</ul>
              </section>
            ))}
          </div>
        </>
      );
    }
    case "entry":
      return (
        <form className="space-y-2.5">
          {[["Customer", ["Party name", "Contact", "Email", "Mobile"]], ["Item", ["Item", "Size", "Quantity (km)", "Standard"]], ["Terms", ["Price basis", "Validity", "Payment terms", "Delivery"]]].map(([title, fields]) => (
            <section key={title as string} className="rounded-panel border border-line-2 bg-surface p-3">
              <h2 className="mb-2 flex items-center gap-2 text-md font-semibold"><FileText className="size-4 text-ink-3" aria-hidden />{title}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
                {(fields as string[]).map((l) => <Field key={l} label={l}><Input /></Field>)}
              </div>
            </section>
          ))}
          <div className="sticky bottom-0 flex items-center gap-2 rounded-panel border border-line-2 bg-surface px-3 py-2">
            <span className="text-md text-ink-2">No changes yet</span>
            <span className="ml-auto flex gap-2"><Button>Cancel</Button><Button variant="primary">Save</Button></span>
          </div>
        </form>
      );
  }
}
