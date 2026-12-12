import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { FlowPage } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { buttonClass } from "@/components/ui/button";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { formFields, getForEdit, picklistOptions } from "@/lib/tender/enquiry-write";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
import { EnquiryForm, type FieldSource } from "../../_form";
import { ItemLinesTable } from "../../_tables";
import { editHref, mayWriteEnquiry, NO_ENQUIRY_WRITE } from "../../_access";

export const metadata = { title: "Enquiry desk · Edit enquiry" };
export const instant = false;

type Row = Record<string, string | null>;
type Mail = { thread_id: string; d: string | null; first_from: string | null; subject: string | null; msg_count: string | null; attach_names: string | null; attach_links: string | null; body: string | null };
// laser-tender app/enquiries/[docket]/edit/page.tsx:11
const READ_ONLY = "Owned by Smartsheet: read-only here. Edit it in Smartsheet - the next import would overwrite any change made on this page.";

const Notice = ({ children }: { children: ReactNode }) => (
  <p role="status" className="rounded-panel border border-line-2 bg-surface p-4 text-label font-semibold text-ink">
    {children}
  </p>
);

/** laser-tender app/enquiries/[docket]/edit/page.tsx:28: the enquiry form (dashboard-owned only), its mails, its item lines and the item-line form (?item=new|<id>). */
export default async function EditEnquiryPage({ params, searchParams }: { params: Promise<{ docket: string }>; searchParams: Promise<{ item?: string | string[] }> }) {
  await connection();
  let docket = (await params).docket;
  try {
    docket = decodeURIComponent(docket);
  } catch {
    /* malformed escape: use as given, it will simply not be found */
  }
  const base = editHref(docket);
  const user = await requireFlowUser(base);
  const mayWrite = mayWriteEnquiry(user);
  const sp = await searchParams;
  const item = typeof sp.item === "string" ? sp.item : undefined;
  const sql = prismaDb(db);
  const shell = (children: ReactNode) => (
    <FlowFrame>
      <FlowPage title={`Enquiry ${docket}`} back={{ href: "/enquiry/new", label: "New enquiry" }}>
        {children}
      </FlowPage>
    </FlowFrame>
  );

  const enquiry = await getForEdit(sql, "sales_enquiry", docket);
  if (!enquiry) return shell(<Notice>Enquiry {docket} was not found. A temporary PENDING number stops working once Smartsheet has issued the real docket number.</Notice>);
  const itemRow: Row | null = item && item !== "new" ? await getForEdit(sql, "item_list", item) : null;
  // laser-tender edit/page.tsx:44-48: mails read for this docket, and where its autofilled values came from
  const [mails, src] = await Promise.all([
    sql.query(
      `SELECT thread_id, to_char(mail_date, 'DD-Mon-YYYY HH24:MI') AS d, first_from, subject, msg_count::text AS msg_count, attach_names, attach_links, left(body, 6000) AS body
       FROM enquiry_mail WHERE docket_no = $1 ORDER BY mail_date`,
      [docket],
    ),
    sql.query("SELECT field_source FROM enquiry WHERE docket_no = $1", [docket]),
  ]);
  const sources: Record<string, FieldSource> = src.rows[0]?.field_source ?? {};
  const fromMail = Object.keys(sources).length > 0;

  const fields = formFields("sales_enquiry");
  const itemFields = formFields("item_list");
  const showItemForm = mayWrite && (item === "new" || (itemRow?.docket_no === docket && itemRow.master === "dashboard"));
  const showEnquiryForm = mayWrite && enquiry.master === "dashboard";
  const keys = [...(showEnquiryForm ? fields : []), ...(showItemForm ? itemFields : [])].flatMap((f) => (f.picklist ? [f.picklist] : []));
  const [options, lines] = await Promise.all([keys.length ? picklistOptions(sql, keys) : {}, tableProps({ name: "tq-enquiry-lines", machineCode: "FLOW", plant: "kgp", scopeKey: docket })]);

  return shell(
    <>
      {docket.startsWith("PENDING-") && <Notice>Temporary docket number. Smartsheet issues the real one at the next mirror run; this page then moves to the new number.</Notice>}
      {fromMail && (
        <Notice>Created automatically from the enquiry mail. Each filled field says where its value came from; fields marked &quot;please check&quot; were read with low confidence or could not be found.</Notice>
      )}

      {mails.rows.length > 0 && (
        <Panel title="Enquiry mail">
          <div className="flex flex-col gap-4">
            {(mails.rows as Mail[]).map((m) => {
              const names = (m.attach_names ?? "").split(",").map((s) => s.trim()).filter(Boolean);
              const links = (m.attach_links ?? "").split(",").map((s) => s.trim());
              return (
                <div key={m.thread_id} className="flex flex-col gap-1 text-label">
                  <strong>{m.subject}</strong>
                  <span className="text-ink-2">
                    {m.first_from} · {m.d} · {m.msg_count} message{m.msg_count === "1" ? "" : "s"}
                  </span>
                  {names.length > 0 && (
                    <span className="flex flex-wrap gap-x-3">
                      {names.map((n, i) =>
                        /^https:\/\//.test(links[i] ?? "") ? (
                          <a key={i} href={links[i]} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-ink hover:underline">
                            {n}
                          </a>
                        ) : (
                          <span key={i}>{n}</span>
                        ),
                      )}
                    </span>
                  )}
                  <details>
                    <summary className="cursor-pointer text-ink-2">Mail text</summary>
                    <pre className="max-h-[320px] overflow-auto whitespace-pre-wrap font-sans text-caption">{m.body}</pre>
                  </details>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      <Panel title="Enquiry">
        {enquiry.master !== "dashboard" ? (
          <Notice>{READ_ONLY}</Notice>
        ) : showEnquiryForm ? (
          <EnquiryForm fields={fields} options={options} initial={enquiry} sources={fromMail ? sources : undefined} target={{ op: "updateEnquiry", docketNo: docket }} submitLabel="Save enquiry" />
        ) : (
          <Notice>{NO_ENQUIRY_WRITE}</Notice>
        )}
      </Panel>

      <Panel
        title="Item lines"
        aside={
          mayWrite && item !== "new" ? (
            <Link href={`${base}?item=new`} className={buttonClass("secondary")}>
              Add item line
            </Link>
          ) : undefined
        }
      >
        <ItemLinesTable props={lines} base={base} mayWrite={mayWrite} />
      </Panel>

      {item && (
        <Panel
          title={item === "new" ? "New item line" : `Item line #${item}`}
          aside={
            <Link href={base} className={buttonClass("secondary")}>
              Close
            </Link>
          }
        >
          {item === "new" && showItemForm ? (
            <EnquiryForm key="new" fields={itemFields} options={options} target={{ op: "addItem", docketNo: docket }} submitLabel="Add item line" />
          ) : showItemForm && itemRow ? (
            <EnquiryForm key={item} fields={itemFields} options={options} initial={itemRow} target={{ op: "updateItem", id: item }} submitLabel="Save item line" />
          ) : (
            <Notice>{!mayWrite ? NO_ENQUIRY_WRITE : itemRow?.docket_no === docket ? READ_ONLY : `Item line #${item} was not found on this docket.`}</Notice>
          )}
        </Panel>
      )}
    </>,
  );
}
