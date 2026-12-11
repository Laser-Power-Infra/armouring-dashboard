import { DeskPage } from "../../enquiry/_desk";

export const metadata = { title: "Asset desk" };
export const instant = false;

export default function AssetDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="asset" {...props} />;
}
