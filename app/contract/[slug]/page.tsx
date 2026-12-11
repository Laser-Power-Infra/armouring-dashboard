import { DeskPage } from "../../enquiry/_desk";

export const metadata = { title: "Contract desk" };
export const instant = false;

export default function ContractDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="contract" {...props} />;
}
