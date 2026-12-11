import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import type { TableName } from "@/lib/tables/defs";
import { TENDER_PAGES, tenderPage, type TenderStage } from "@/lib/tender/pages";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";

/**
 * One page of the enquiry or quotation desk (merged from laser-tender, lib/tender/pages.ts): its shared table, company
 * level, signed-in readers only (commercial data, as Business Flow). `?status=` opens the mails on one status.
 */
export async function DeskPage({ stage, params, searchParams }: { stage: TenderStage; params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { slug } = await params;
  const page = tenderPage(stage, slug);
  if (!page) notFound();
  const user = await requireFlowUser(`/${stage}/${slug}`);
  if (page.roles && !page.roles.includes(user.role ?? "")) notFound(); // e.g. Asset: the roles that may view everything
  const status = (await searchParams).status;
  return (
    <FlowFrame>
      <FlowPage title={page.label} subtitle={page.summary}>
        <ServerTable
          name={page.table as TableName}
          machineCode="FLOW"
          plant="kgp"
          initialFilters={typeof status === "string" && status ? { status: [status] } : undefined}
        />
      </FlowPage>
    </FlowFrame>
  );
}

/** A desk's own address (/enquiry, /contract, …) opens its first page. */
export const firstPage = (stage: TenderStage) => `/${stage}/${TENDER_PAGES.find((p) => p.stage === stage)!.slug}`;
