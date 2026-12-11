import { DeskPage } from "../../enquiry/_desk";

export const metadata = { title: "Quotation desk" };
export const instant = false;

export default function QuotationDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="quotation" {...props} />;
}
