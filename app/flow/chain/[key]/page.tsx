import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import type { ContractRow, FlowChainData, FlowMail } from "@/components/flow/data-shapes";
import { DocsLink, LanLink } from "@/components/flow/lan-link";
import { FlowPage } from "@/components/flow/page";
import { SyncStrip } from "@/components/flow/sync-strip";
import { Empty } from "@/components/ui/feedback";
import { Badge, Panel } from "@/components/ui/panel";
import { flowChain } from "@/lib/flow/data";
import { int } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { itemId } from "@/lib/sales/status";
import { requireFlowUser } from "../../_auth";

export const metadata = { title: "Item chain (Business Flow)" };
export const instant = false;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const q = (v: number | null | undefined) => (typeof v === "number" ? (Math.round(v * 1000) / 1000).toLocaleString("en-IN") : "–");
const t = (v: string | null | undefined) => v || "–";

/**
 * One item's golden thread (baseline): Tender ref. → Docket (ENQ) → Quotation no. → SC line → the plant's MC and
 * production order chain, with the mails mapped to the order. Opened by any of those numbers.
 */
export default async function FlowChainPage({ params }: { params: Promise<{ key: string }> }) {
  await connection();
  const key = decode((await params).key);
  await requireFlowUser(`/flow/chain/${encodeURIComponent(key)}`);
  const chain: FlowChainData | null = await flowChain(key);
  if (!chain) notFound();
  const { tender, enquiries, quotations, contracts, mails } = chain;
  const byQuotation = groupBy(quotations, (l) => l.quotationNo);
  const byContract = groupBy(contracts, (l) => l.contractNo);
  const newestFirst = [...mails].sort((a, b) => (b.mailDate ?? "").localeCompare(a.mailDate ?? ""));

  return (
    <FlowPage title={`Item chain: ${key}`} subtitle="Each stage's document, carrying the number of the stage before it. A stage with nothing linked says so." back={{ href: "/flow", label: "Flow Home" }}>
      <p className="flex flex-wrap items-center gap-2 text-label text-ink-2">
        <DocsLink chainKey={key} />
        <span>for this item&apos;s documents (office network only; the dashboard keeps no copy).</span>
      </p>
      <SyncStrip sources={["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts", "mailTrail"]} statuses={chain.lastSynced} labels={{ erpContracts: "SFG (live ERP) – contract lines" }} />

      <ol className="space-y-3">
        <Stage n={0} name="Tender" linked={!!tender}>
          {tender && (
            <Doc
              title={tender.tenderRefNo ?? tender.tenderVrno}
              lan={<LanLink app="tenders" number={tender.tenderRefNo ?? tender.tenderVrno} />}
              facts={[
                ["ERP tender", tender.tenderVrno],
                ["Organisation", t(tender.customer)],
                ["Due", t(tender.deadline ?? tender.dueDate)],
                ["Our rank", t(tender.result?.ourRank)],
                ["Result", tender.won === true ? "Won" : tender.won === false ? "Lost" : "Open"],
              ]}
            />
          )}
        </Stage>

        <Stage n={1} name="Enquiry" linked={enquiries.length > 0}>
          {enquiries.map((e) => (
            <Doc
              key={e.docketNo}
              title={e.docketNo}
              lan={<LanLink app="terminal" number={e.docketNo} />}
              facts={[
                ["Date", t(e.enquiryDate)],
                ["Party", t(e.party)],
                ["Type", t(e.type)],
                ["Item", t(e.item)],
                ["Qty", q(e.tenderQty)],
                ["Allocated to", e.allocatedTo ?? "Unallocated"],
                ["Held by", t(e.heldBy)],
              ]}
            />
          ))}
        </Stage>

        <Stage n={2} name="Quotation" linked={quotations.length > 0}>
          {[...byQuotation].map(([no, lines]) => (
            <Doc
              key={no}
              title={no}
              lan={<LanLink app="terminal" number={no} />}
              facts={[
                ["Date", t(lines[0].quotationDate)],
                ["Client", t(lines[0].client)],
                ["Lines", int(lines.length)],
                ["Value", rupees(lines.reduce((a, l) => a + (l.value ?? 0), 0))],
                ["Tender (ERP)", t(lines[0].tenderVrno)],
              ]}
            >
              <LineList lines={lines.map((l) => `${l.slno}. ${t(l.itemName)} · ${q(l.qty)} ${l.um ?? ""}${l.contractNo ? ` → ${l.contractNo}` : ""}`)} />
            </Doc>
          ))}
        </Stage>

        <Stage n={3} name="Sales contract" linked={contracts.length > 0}>
          {[...byContract].map(([no, lines]) => (
            <Doc
              key={no}
              title={no}
              lan={<LanLink app="terminal" number={no} />}
              facts={[
                ["Date", t(lines[0].contractDate)],
                ["LOI / PO no.", t(lines[0].partyOrderNo)],
                ["LOI / PO date", t(lines[0].partyOrderDate)],
                ["Quotation no.", t(lines[0].quotationNo)],
                ["Customer", t(lines[0].customerCode)],
              ]}
            >
              <ContractLines lines={lines} />
            </Doc>
          ))}
        </Stage>

        <li className="rounded-panel border border-dashed border-line bg-surface p-4">
          <div className="text-label text-ink-2">
            <span className="font-semibold text-ink">Stages 4–5 · MC and production order</span> are shown on the plant pages: open a contract line&apos;s
            &ldquo;MC → production order&rdquo; link above (open lines, Kharagpur).
          </div>
        </li>
      </ol>

      <Panel id="mails" title={`Mail trail (${int(mails.length)})`} subtitle="Mails mapped to this order, newest first." glyph="chat">
        {newestFirst.length ? <MailTable mails={newestFirst} /> : <Empty>No mails mapped to this order yet.</Empty>}
      </Panel>
    </FlowPage>
  );
}

function groupBy<T>(xs: T[], k: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(k(x), [...(m.get(k(x)) ?? []), x]);
  return m;
}

function Stage({ n, name, linked, children }: { n: number; name: string; linked: boolean; children: ReactNode }) {
  return (
    <li className="rounded-panel border border-line-2 bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="num inline-flex size-7 items-center justify-center rounded-full bg-(--brand-blue) text-caption font-semibold text-white">{n}</span>
        <h2 className="text-title text-(--brand-blue)">{name}</h2>
        {!linked && (
          <Badge tone="warning">
            <span aria-hidden className="mr-1 font-bold">!</span>Not linked: no document found for this item
          </Badge>
        )}
      </div>
      {linked && <div className="space-y-3">{children}</div>}
    </li>
  );
}

function Doc({ title, lan, facts, children }: { title: string; lan: ReactNode; facts: [string, string][]; children?: ReactNode }) {
  return (
    <div className="rounded-control border border-line-2 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={`/flow/chain/${encodeURIComponent(title)}`} className="num text-body font-semibold text-primary hover:underline">
          {title}
        </Link>
        <span className="ml-auto">{lan}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-label sm:grid-cols-3 lg:grid-cols-6">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-caption text-ink-2">{k}</dt>
            <dd className="truncate" title={v}>{v}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

function LineList({ lines }: { lines: string[] }) {
  return (
    <ul className="mt-2 space-y-0.5 border-t border-line-2 pt-2 text-label text-ink-2">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

const cell = "border-b border-line-2 px-2 py-1.5";
const head = "border-b border-line-2 bg-ground px-2 py-1.5 text-caption font-normal text-ink-2";

function ContractLines({ lines }: { lines: ContractRow[] }) {
  const cols = ["Line", "Item", "Contract", "MC", "Offered", "Inspected", "DI", "Billed", "Cancelled", "Balance", "Plant chain"];
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-label">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} className={head}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.slno}>
              <td className={`${cell} num`}>{l.slno}</td>
              <td className={cell}>{t(l.itemName)}</td>
              {[l.contractQty, l.mcQty, l.offeredQty, l.inspectedQty, l.diQty, l.billedQty ?? l.invoiceQty, l.cancelledQty, l.balance].map((v, i) => (
                <td key={i} className={`${cell} num text-right`}>
                  {q(v)}
                </td>
              ))}
              <td className={cell}>
                {(l.balance ?? 0) > 0 ? (
                  <Link href={`/kgp/factory/items/${encodeURIComponent(itemId(l.contractNo, l.slno))}`} className="whitespace-nowrap font-medium text-primary hover:underline">
                    MC → production order
                  </Link>
                ) : (
                  <span className="text-ink-2">Closed line</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MailTable({ mails }: { mails: FlowMail[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-label">
        <thead>
          <tr>
            {["Date", "Subject", "Sender", "Document", "Order", "Mail"].map((c) => (
              <th key={c} className={head}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {mails.map((m, i) => (
            <tr key={`${m.link ?? ""}${i}`}>
              <td className={`${cell} num whitespace-nowrap`}>{t(m.mailDate)}</td>
              <td className={cell}>{t(m.subject)}</td>
              <td className={cell}>{t(m.sender)}</td>
              <td className={cell}>{m.docType ? <Badge tone="neutral">{m.docType}</Badge> : "–"}</td>
              <td className={`${cell} num whitespace-nowrap`}>
                {m.orderKey} <span className="text-caption text-ink-2">({m.keyType})</span>
              </td>
              <td className={cell}>
                {m.link && /^https?:\/\//i.test(m.link) ? (
                  <a href={m.link} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-medium text-primary hover:underline">
                    Open mail ↗
                  </a>
                ) : (
                  "–"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

