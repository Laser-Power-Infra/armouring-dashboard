import { DeskPage } from "../_desk";

export const metadata = { title: "Enquiry desk" };
export const instant = false;

export default function EnquiryDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="enquiry" {...props} />;
}
