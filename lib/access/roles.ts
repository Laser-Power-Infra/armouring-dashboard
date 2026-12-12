// Users, roles and permissions (user, 10-Dec-26 item 2): one model for the whole app. DRAFT – MD Sir to confirm.
// A page or action asks can(user, "<permission>"); it never compares role names itself. Factory entry rights stay in
// lib/factory/rights.ts (per user, defaulting from the role). Pure: used by server code, client tables and tests.

export const DRAFT_NOTE = "Draft – MD Sir to confirm";

export const PERMISSIONS = [
  { key: "view.all", label: "View everything", hint: "Every page and table, also those kept to a few roles" },
  { key: "view.profit", label: "View profit", hint: "Profit and margins by order and business" },
  { key: "view.comparatives", label: "View comparatives", hint: "Competitor rates and comparatives" },
  { key: "view.costing", label: "View costing", hint: "Cost sheets, GTP, drum and freight" },
  { key: "view.usage", label: "View usage log", hint: "Who signed in, viewed and changed what (/admin/usage)" },
  { key: "view.asset", label: "View asset", hint: "Car maintenance (Asset pages)" },
  { key: "edit.costing", label: "Edit costing", hint: "Enter and review cost sheets" },
  { key: "edit.gtp", label: "Edit GTP / CSD", hint: "GTP and CSD entry and review" },
  { key: "edit.drum", label: "Edit drum", hint: "Drum choice and drum cost" },
  { key: "edit.freight", label: "Edit freight", hint: "Freight quotes and actuals" },
  { key: "edit.quotationNo", label: "Fill quotation no.", hint: "Enter the quotation no. against an enquiry" },
  { key: "edit.quotationStatus", label: "Edit quotation status", hint: "Quotation status and follow-up" },
  { key: "edit.itemProposal", label: "Edit item proposal", hint: "Technical item proposal" },
  { key: "edit.tender", label: "Edit tenders", hint: "Tender quotations update" },
  { key: "edit.enquiry", label: "Enter enquiries", hint: "Enquiry entry" },
  { key: "edit.marketingInput", label: "Edit marketing inputs", hint: "The marketing-input columns only" },
  { key: "edit.settings", label: "Edit settings", hint: "Business settings and thresholds (settings table)" },
  { key: "edit.system", label: "Edit system", hint: "System set-up: sync schedules, technical switches" },
  { key: "edit.connections", label: "Edit data connections", hint: "Connect sources and start a sync" },
  { key: "edit.users", label: "Manage users", hint: "Users, roles and the admin pages" },
  { key: "approve", label: "Approve", hint: "The MD's approvals (lots, decisions)" },
] as const;
export type Permission = (typeof PERMISSIONS)[number]["key"];
export const isPermission = (s: string): s is Permission => PERMISSIONS.some((p) => p.key === s);
const ALL = PERMISSIONS.map((p) => p.key) as Permission[];

export type RoleDef = { key: string; label: string; who: string; description: string; permissions: readonly Permission[]; legacy?: true };

/** Business roles (draft), then the roles the app had before 10-Dec-26 (kept as they were). */
export const ROLE_DEFS: readonly RoleDef[] = [
  { key: "admin", label: "Admin", who: "Puja", description: "View and change everything: approvals, settings, thresholds, users.", permissions: ALL },
  {
    key: "director",
    label: "Director",
    who: "Deepak Goel (MD Sir), Devesh Goel, Akshat Goel",
    description: "View everything, incl. comparatives and profit; no edit.",
    permissions: ["view.all", "view.profit", "view.comparatives", "view.costing", "view.usage"],
  },
  { key: "costing", label: "Costing", who: "Touhid Alam", description: "Costing edit and review, GTP, drum, freight; fills the quotation no.", permissions: ["view.costing", "edit.costing", "edit.gtp", "edit.drum", "edit.freight", "edit.quotationNo"] },
  { key: "quotation", label: "Quotation status", who: "Pritikana Maity", description: "Quotation status and follow-up edit; costing view only.", permissions: ["view.costing", "edit.quotationStatus"] },
  { key: "technical", label: "Technical", who: "Soumyashree Samanta, Soumitra Dey", description: "Item proposal and GTP / CSD review edit; costing view.", permissions: ["view.costing", "edit.itemProposal", "edit.gtp"] },
  { key: "tender", label: "Tender", who: "Chandan Paul", description: "Tender quotations update; the rest view only.", permissions: ["view.costing", "edit.tender"] },
  { key: "enquiry", label: "Enquiry entry", who: "Marketing and laser entry staff", description: "Enquiry entry and the marketing-input columns only.", permissions: ["edit.enquiry", "edit.marketingInput"] },
  { key: "it", label: "IT", who: "Bidyut, Asmita, Minmoy, Mohanish", description: "System set-up and data connections; business data view only.", permissions: ["edit.system", "edit.connections"] },
  // laser-tender ASSET role (proxy.ts:1): car maintenance only; every other signed-in page and table is closed to it.
  { key: "asset", label: "Asset", who: "Car maintenance staff", description: "Car maintenance only (Asset pages); nothing else.", permissions: ["view.asset"] },
  { key: "viewer", label: "Viewer", who: "Anyone else signed in", description: "Read only.", permissions: [] },
  // Before 10-Dec-26: what they may enter is their Factory rights (lib/factory/rights.ts); Club & Run and the assistant read the role itself.
  { key: "planner", label: "Planner", who: "", description: "Factory: drawings, order mails, offers. Assistant: planning questions.", permissions: [], legacy: true },
  { key: "plant", label: "Plant", who: "", description: "Factory: material, steel, cut-section, drawings. Club & Run: Sent to plant.", permissions: [], legacy: true },
  { key: "operator", label: "Operator", who: "", description: "Factory: material, steel. Assistant: own machine only.", permissions: [], legacy: true },
  { key: "inspection", label: "Inspection", who: "", description: "Factory: cut-section. Assistant: own machine only.", permissions: [], legacy: true },
];

export const ROLE_KEYS = ROLE_DEFS.map((r) => r.key);
export const isRole = (s: string) => ROLE_KEYS.includes(s);
export const roleDef = (role: string | null | undefined): RoleDef => ROLE_DEFS.find((r) => r.key === role) ?? ROLE_DEFS.find((r) => r.key === "viewer")!;
/** "Director (draft – MD Sir to confirm)"; a role from before 10-Dec-26 is shown by its name only. */
export const roleLabel = (role: string | null | undefined) => {
  const d = roleDef(role);
  return d.legacy ? d.label : `${d.label} (${DRAFT_NOTE.replace("Draft", "draft")})`;
};

/** A role's permissions; an unknown role has none. */
export const permissionsOf = (role: string | null | undefined): readonly Permission[] => ROLE_DEFS.find((r) => r.key === role)?.permissions ?? [];

/** May this user do it? Signed out: nothing. The one check pages and actions use. */
export const can = (user: { role?: string | null } | null | undefined, permission: Permission) => !!user && permissionsOf(user.role).includes(permission);

/** The answer when the permission is missing. */
export const NO_PERMISSION = (permission: Permission) =>
  `You can view this, but not change it: it needs the "${PERMISSIONS.find((p) => p.key === permission)!.label}" permission (${permission === "edit.settings" ? "the admin" : "ask the admin"}).`;

/** The roles that have a permission, for table `roles` lists (lib/tables). */
export const rolesWith = (permission: Permission) => ROLE_DEFS.filter((r) => r.permissions.includes(permission)).map((r) => r.key);

/** A role kept to one desk (laser-tender proxy.ts:7-13): its path, or null when the role is not limited. */
export const onlyPath = (role: string | null | undefined): string | null => (role === "asset" ? "/asset" : null);

/** /admin pages (proxy.ts): the usage log for those who may view it, every other admin page for those who manage users. */
export const adminPermission = (pathname: string): Permission => (pathname === "/admin/usage" || pathname.startsWith("/admin/usage/") ? "view.usage" : "edit.users");
