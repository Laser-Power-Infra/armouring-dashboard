import { redirect } from "next/navigation";
import { firstPage } from "../enquiry/_desk";

export default function AssetDesk() {
  redirect(firstPage("asset"));
}
