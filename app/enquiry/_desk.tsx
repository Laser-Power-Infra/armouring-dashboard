import { after, connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Suspense, type CSSProperties } from "react";
import { Skeleton } from "@/components/ui/feedback";
import Link from "next/link";
import { FlowPage } from "@/components/flow/page";
import { SettingsSheet } from "@/components/ui/sheet";
import { ServerTable, tableProps, type TableOptions } from "@/components/table/server-table";
import { CLEAR_EDIT, TENDER_TABLES } from "@/lib/tables/defs-tender";
import { allocatedToOptions } from "@/lib/tender/enquiry-detail";
import { prismaDb } from "@/lib/tender/sql";
import { mayWriteGtp } from "@/lib/gtp/desk";
import { clientColumns, TABLES } from "@/lib/tables/defs";
import { tableFor } from "@/lib/tables/own";
import { GTP_TABLES } from "@/lib/tables/defs-gtp";
import { openDocket } from "./docket/open";
import { EnquiriesReadTable, EnquiriesTable } from "./_tables";
import { ContractGtpTable } from "../contract/_contract-gtp";
import { SupplyDeskTable } from "../masters/_supply/desk";
import { NewEnquiryForm } from "./_form";
import { mayWriteEnquiry } from "./_access";
import type { TableName } from "@/lib/tables/defs";
import { tenderPage, type TenderStage } from "@/lib/tender/pages";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { can } from "@/lib/access/roles";
import { partsOf } from "@/lib/access/columns";

import { JobButton, RefreshButton } from "./docket/_edit";
import { compareCostingsAction, costPendingAction } from "./docket/actions";
import { db } from "@/lib/db";
import { readPageSummaries, summaryKey } from "@/lib/tender/page-summary";
import { LogisticsGate, LogisticsInfo } from "../logistics/_gate";
import { AuctionDesk } from "../logistics/_auction";
import { deskFreshness, deskSheet } from "@/lib/tender/sync/freshness";
import { syncSheetAction } from "./actions";

/**
 * One page of the enquiry or quotation desk (merged from laser-tender, lib/tender/pages.ts): its shared table, company
 * level, signed-in readers only (commercial data, as Business Flow). `?status=` opens the mails on one status.
 */
export async function DeskPage({ stage, params, searchParams }: { stage: TenderStage; params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { slug } = await params;
  const page = tenderPage(stage, slug);
  // Pages moved off the Quotation desk to Masters (user, 15-Dec-26): old links still land.
  if (!page && stage === "quotation" && tenderPage("masters", slug)) redirect(`/masters/${slug}`);
  if (!page) notFound();
  // The enquiry desk is one page, Enquiries: a docket's items, documents, PV terms and mails are in its row's dropdown (user, 15-Dec-26).
  // Standard CSD and Type test reports are masters of their own under 1 Enquiry (user, 16-Dec-26).
  if (stage === "enquiry" && slug !== "enquiries" && page.group !== "Standard documents") redirect("/enquiry/enquiries");
  // AI costing runs by itself in the background whenever the desk is opened (at most one batch every 10 minutes), 16-Dec-26
  if ((stage === "enquiry" && slug === "enquiries") || stage === "quotation")
    after(async () => {
      try {
        const { autoCostBatch } = await import("@/lib/tender/auto-cost");
        const { todayIst } = await import("@/lib/tender/logistics-data");
        await autoCostBatch(prismaDb(db, 280_000), todayIst(), 240_000);
      } catch (e) { console.error("[AutoCost]", e); }
    });
  const sp = await searchParams;
  const { status } = sp;
  const user = await requireFlowUser(`/${stage}/${slug}`);
  // a person kept to the dockets allocated to him reads the same list, narrowed (user, 17-Dec-26; lib/access/own-dockets.ts);
  // everyone reads it without the column sets not given to him (user, 18-Dec-26; lib/access/columns.ts)
  const fullDef = TABLES[page.table as TableName];
  const mine = tableFor(fullDef, user);
  if (mine === null) notFound();
  const ownDef = mine !== fullDef ? mine : undefined; // the same for every viewer when nothing is taken out: the cached first page

  if (page.roles && !page.roles.includes(user.role ?? "")) notFound(); // e.g. Asset: the roles that may view everything
  // The enquiry list (laser-tender home): the docket number opens its details in a side window; "Refresh data" for those who may edit enquiries.
  const enquiries = page.table === "tq-enquiries";
  const mayEdit = enquiries && (can(user, "edit.enquiry") || can(user, "edit.tender"));
  // The editable cells of the list: also the "user" role (Puja, 15-Dec-26); viewer stays read only.
  const mayEditRows = mayEdit || (enquiries && can(user, "edit.enquiryRows"));
  const options: TableOptions = {
    ...(ownDef ? { def: ownDef } : { name: page.table as TableName }),
    machineCode: "FLOW",
    plant: "kgp",
    initialFilters: typeof status === "string" && status ? { status: [status] } : undefined,
  };
  // Those who may edit edit in the rows, as in laser-tender's list; everyone else reads the same table.
  // "Generate" in the Auto costing column needs the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts): the admin, who may also edit.
  const mayWrite = enquiries && mayWriteEnquiry(user);
  // The Compare window of a line's GTP cell (./_gtp-compare.tsx)
  const diff = GTP_TABLES["gtp-compare-rows"];
  const draft = GTP_TABLES["gtp-auto-values"];
  const costDiff = TENDER_TABLES["tq-costing-diff"];
  const compare = { openDocket, parts: partsOf(user), costing: { mayRun: mayEdit, table: { table: costDiff.name, machine: "FLOW", title: costDiff.title, columns: clientColumns(costDiff), defaultSort: costDiff.defaultSort, defaultSize: costDiff.defaultSize } }, auto: { table: draft.name, machine: "FLOW", title: draft.title, columns: clientColumns(draft), defaultSort: draft.defaultSort, defaultSize: draft.defaultSize }, mayWrite: mayWriteGtp(user), table: { table: diff.name, machine: "FLOW", title: diff.title, columns: clientColumns(diff), defaultSort: diff.defaultSort, defaultSize: diff.defaultSize } };
  const table = page.table === "tq-supply-history" || page.table === "tq-performance" ? <SupplyDeskTable table={page.table} options={options} user={user} /> : page.table === "tq-contract-gtp" ?<ContractGtpTable props={await tableProps(options)} mayWrite={mayWriteGtp(user)} /> : page.table === "tq-log-auction" ? <Suspense fallback={<Skeleton rows={8} />}><AuctionDesk tab={sp.tab} company={sp.company} from={sp.from} to={sp.to} /></Suspense> : mayEditRows ? <EnquiriesTable compare={compare} props={await tableProps(options)} assignees={await allocatedToOptions(db)} clear={CLEAR_EDIT} mayCost={can(user, "edit.settings")} /> : enquiries ? <EnquiriesReadTable compare={compare} props={await tableProps(options)} /> : <ServerTable {...options} />;
  return (
    <FlowFrame>
      {/* the rows' highlight colour on Enquiries (user, 16-Dec-26); contents: no box of its own */}
      <div className="contents" style={enquiries ? ({ "--row-tint": "var(--butter-surface)" } as CSSProperties) : undefined}>
      <FlowPage
        title={page.label}
        subtitle={<>{(await readPageSummaries(db))[summaryKey(page)] ?? page.summary}{stage === "logistics" && <LogisticsInfo />}</>}
        updated={(await deskFreshness(db, page.table)) || undefined}
        actions={enquiries || mayEdit || mayWrite || deskSheet(page.table) ? <>{deskSheet(page.table) && <JobButton label="Sync" busy="Syncing…" run={syncSheetAction.bind(null, page.table)} reload />}{enquiries && !user.own && <Link href="/enquiry/schedules" className="press inline-flex h-8 items-center rounded-lg bg-surface px-3 text-md font-medium text-ink edge hover:bg-hover">Purchase by item schedule</Link>}{mayWrite && <NewEnquiry />}{mayEdit && <><RefreshButton /><JobButton label="Cost pending" busy="Costing…" run={costPendingAction} /><JobButton label="Compare costings" busy="Comparing…" run={compareCostingsAction} /></>}</> : undefined}
      >
        {stage === "logistics" ? <LogisticsGate>{table}</LogisticsGate> : table}
      </FlowPage>
      </div>
    </FlowFrame>
  );
}

/** laser-tender app/enquiries/new/page.tsx, as a dialog: the form; on create it opens the new docket's edit page (EnquiryForm). */
function NewEnquiry() {
  return (
    <SettingsSheet title="New enquiry" label="New enquiry" icon={<Plus className="size-3.5" aria-hidden />}>
      {/* laser-tender app/enquiries/new/page.tsx:33-36, reworded: the mirror to Smartsheet (its sync/mirror_to_smartsheet.ts) is not ported */}
      <p className="mb-4 text-label text-ink-2">
        The enquiry gets its docket number from the app: the next number in the Smartsheet series with the suffix -A (for example ENQ-22484-25-26-A).
        During the parallel run the team also enters it in Smartsheet; that ENQ number is then shown beside it as the parallel docket.
      </p>
      <NewEnquiryForm />
    </SettingsSheet>
  );
}


/** A desk's own address (/enquiry, /contract, …) opens its first page. */
