// The Business Flow user view (baseline "user views"): one data, six ways to show it. Phase A only remembers the
// choice; the views' own behaviour comes later (build step 1). Default: Smart.
import { cookies } from "next/headers";
import { DEFAULT_VIEW, isView, VIEW_COOKIE, type FlowView } from "@/components/flow/views";

export { FLOW_VIEWS, VIEW_COOKIE, DEFAULT_VIEW, isView, type FlowView } from "@/components/flow/views";

/** The reader's chosen view (request time). */
export async function flowView(): Promise<FlowView> {
  const v = (await cookies()).get(VIEW_COOKIE)?.value;
  return isView(v) ? v : DEFAULT_VIEW;
}
