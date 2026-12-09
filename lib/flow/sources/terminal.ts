// The LASERPOWER ENQUIRY terminal (office LAN, http://192.168.1.190:4173). Checked 09-Dec-26 with plain GETs:
// its pages load their data through Next.js server actions (POST) behind a NextAuth session (/api/auth/session is
// empty without a login), and it has no GET JSON API, so its 6,101 enquiry rows are NOT read here. Its own source is a
// Smartsheet sheet ("Smartsheet live"), which is being replaced by the office app with its database on the office server (Puja,
// 10-Dec-26): read-only access to that database (or a GET export from the terminal) is needed; no Smartsheet dependency.
// This file holds what is known without reading it: docket numbers and the per-docket page links.
import { LAN_LINKS } from "../types.ts";
import { text } from "./util.ts";

/**
 * A docket in any written form → "ENQ-20799" (the key without the financial-year suffix):
 * "ENQ-20799-25-26", "ENQ-20799", "ENQ 20418", "enq20418", or a bare "10773" (executive register).
 */
export function docketKey(v: unknown): string | null {
  const s = text(v)?.toUpperCase();
  if (!s) return null;
  const m = /^(?:ENQ[\s-]*)?(\d{4,6})(?:[\s-]+\d{2}[\s-]+\d{2})?$/.exec(s) ?? /\bENQ[\s-]*(\d{4,6})\b/.exec(s);
  return m ? `ENQ-${m[1]}` : null;
}

/** Per-docket pages seen in the terminal's bundle (they work on the office network only, after login). */
export const terminalLinks = {
  home: LAN_LINKS.terminal.url,
  /** The enquiry's edit form (the terminal has no read-only detail URL; the Home detail panel opens in place). */
  enquiry: (docket: string) => `${LAN_LINKS.terminal.url}enquiries/${encodeURIComponent(docket)}/edit`,
  costing: (docket: string) => `${LAN_LINKS.terminal.url}costing/${encodeURIComponent(docket)}`,
  attachment: (docket: string) => `${LAN_LINKS.terminal.url}api/costing/download?docket=${encodeURIComponent(docket)}`,
  enquiryMails: `${LAN_LINKS.terminal.url}enquiries/mails`,
  salesContract: `${LAN_LINKS.terminal.url}sales-contract`,
  report: (tab: "erp-tenders" | "erp-quotations" | "erp-contracts" | "quotations" | "ce-lot-review" | "ce-pending-order" | "ce-tva" | "ce-rm-req") => `${LAN_LINKS.terminal.url}reports?tab=${tab}`,
} as const;
