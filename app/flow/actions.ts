"use server";

import { cookies } from "next/headers";
import { isView, VIEW_COOKIE } from "./_view";

/** Remembers the reader's Business Flow view for a year. Only a known view name is stored. */
export async function setFlowView(view: string) {
  if (!isView(view)) return;
  (await cookies()).set(VIEW_COOKIE, view, { path: "/flow", maxAge: 365 * 86_400, sameSite: "lax", httpOnly: true });
}
