import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { formFields, picklistOptions } from "@/lib/tender/enquiry-write";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { EnquiryForm } from "../_form";
import { NewEnquiriesTable } from "../_tables";
import { mayWriteEnquiry, NO_ENQUIRY_WRITE } from "../_access";

export const metadata = { title: "Enquiry desk · New enquiry" };
export const instant = false;

/** laser-tender app/enquiries/new/page.tsx: the enquiries created in the dashboard, then the form to add one. */
export default async function NewEnquiryPage() {
  await connection();
  const user = await requireFlowUser("/enquiry/new");
  const mayWrite = mayWriteEnquiry(user);
  const fields = formFields("sales_enquiry");
  const [options, created] = await Promise.all([
    mayWrite ? picklistOptions(prismaDb(db), fields.flatMap((f) => (f.picklist ? [f.picklist] : []))) : {},
    tableProps({ name: "tq-enquiries-new", machineCode: "FLOW", plant: "kgp" }),
  ]);
  return (
    <FlowFrame>
      <FlowPage title="New enquiry" subtitle="Enquiries created in the dashboard, and the form to add one.">
        <NewEnquiriesTable props={created} />
        <Panel title="Add an enquiry">
          {/* laser-tender app/enquiries/new/page.tsx:33-36 */}
          <p className="mb-4 text-label text-ink-2">
            The enquiry is saved with a temporary docket number (PENDING-n). Smartsheet issues the real docket number when the row is mirrored; it then replaces the temporary one
            everywhere.
          </p>
          {mayWrite ? <EnquiryForm fields={fields} options={options} target={{ op: "createEnquiry" }} submitLabel="Create enquiry" /> : <p className="text-label text-ink-2">{NO_ENQUIRY_WRITE}</p>}
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
