import { can } from "@/lib/access/roles";

/** Who may create / edit enquiries and act on enquiry mails: an enquiry or tender business role, or admin (laser-tender: any signed-in user). */
export const mayWriteEnquiry = (user: { role?: string | null } | null | undefined) => can(user, "edit.enquiry") || can(user, "edit.tender");
/** The edit page of an enquiry (laser-tender /enquiries/<docket>/edit). */
export const editHref = (docket: string) => `/enquiry/edit/${encodeURIComponent(docket)}`;
export const NO_ENQUIRY_WRITE = "You can view this, but not change it: it needs an enquiry or tender role (ask the admin).";
