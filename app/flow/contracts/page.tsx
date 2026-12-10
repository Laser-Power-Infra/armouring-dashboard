import { connection } from "next/server";
import type { ContractRow, FlowList } from "@/components/flow/data-shapes";
import { LanLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { inPeriod, one, periodOf, periodOptions, periodStart, sum } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { Panel, Stat } from "@/components/ui/panel";
import { flowContracts } from "@/lib/flow/data";
import { int, km } from "@/lib/format";
import { rupees } from "@/lib/sales/offer-plan";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Contracts (Business Flow)" };
export const instant = false;

/** The live source for contracts in hand and their progress (Puja, 10-Dec-26). */
const SFG_LABEL = "SFG (live ERP) – contract lines";

/** Stage 3 – Sales Contract: contract lines from SFG (live ERP), with execution progress per line and its mails. */
export default async function FlowContractsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/contracts");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const data: FlowList<ContractRow> = await flowContracts();
  const lines = data.rows.filter((c) => inPeriod(c.contractDate, start));
  const open = lines.filter((c) => (c.balance ?? 0) > 0);
  const numbers = new Set(lines.map((c) => c.contractNo));
  const kmLines = open.filter((c) => (c.um ?? "").toUpperCase().startsWith("K"));

  const table = await flowProps("flow-contracts", { period });

  const sync = syncHeader(["erpContracts", "mailTrail"], data.lastSynced, { erpContracts: SFG_LABEL });

  return (
    <FlowFrame>
      <FlowPage
        title="Stage 3 · Sales contracts"
        subtitle={<>Contract lines from SFG (live ERP), with each line&apos;s progress: MC, offer, inspection, DI, billed and balance. Open a contract number for its chain and mail trail.{sync.sources}</>}
        updated={sync.updated}
        actions={
          <>
            <LinkSwitch label="Period" options={periodOptions("/flow/contracts", sp)} current={period} />
            <LanLink app="terminal" />
            <FlowViewSwitch />
          </>
        }
      >
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
          <Stat label="Contracts" value={int(numbers.size)} note={`${int(lines.length)} lines`} />
          <Stat label="Lines with balance" value={int(open.length)} />
          <Stat label="Balance in km (km lines)" value={km(sum(kmLines.map((c) => c.balance)), 1)} unit="km" />
          <Stat label="Contract value" value={rupees(sum(lines.map((c) => c.value)))} />
        </div>
        <Panel
          id="contracts"
          title="Contract lines"
          subtitle="Quantities in the line's unit. Mails: mails mapped to the order; opens the chain with the mail trail. MC → production order opens the plant's own chain for open lines."
        >
          <FlowTable props={table} chain={{ contractNo: "contractNo", mails: "contractNo", quotationNo: "quotationNo", tenderVrno: "tenderVrno" }} lan={{ app: "terminal", numberKey: "contractNo", docsKey: "contractNo" }} />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
