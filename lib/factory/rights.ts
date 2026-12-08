// Factory rights: what a user may enter or change in the Factory tab. Everyone signed in may view every Factory page.
// Each user's rights default from their role; an admin can set them per user on /admin/users (null = role default).
export const RIGHTS = [
  { key: "material", label: "Material in", hint: "Enter and link material receipts" },
  { key: "steel", label: "Steel to bobbin", hint: "Enter coils and bobbins" },
  { key: "samples", label: "Cut-section", hint: "Start sampling, set lot limits, enter readings" },
  { key: "rules", label: "IS rules", hint: "Change IS limits and switch checks on or off" },
  { key: "drawings", label: "Drawings", hint: "Add drawings" },
  { key: "mails", label: "Order mails", hint: "Read mails now, link and unlink them" },
  { key: "offers", label: "Offers to raise", hint: "Mark a contract line's part offer acceptable or not" },
  { key: "delivery", label: "Delivery location", hint: "Record a production order's delivery location (MD R5)" },
  { key: "inspdocs", label: "Inspection documents", hint: "Mark inspection documents ready, enter drum lengths, record the inspection" },
] as const;
export type Right = (typeof RIGHTS)[number]["key"];
export const isRight = (s: string): s is Right => RIGHTS.some((r) => r.key === s);

const ALL = RIGHTS.map((r) => r.key) as Right[];
export const ROLE_RIGHTS: Record<string, Right[]> = {
  admin: ALL,
  plant: ["material", "steel", "samples", "drawings"],
  planner: ["drawings", "mails", "offers", "inspdocs", "delivery"],
  operator: ["material", "steel"],
  inspection: ["samples", "inspdocs"],
  viewer: [],
};

/** The user's rights: admin always has all; else their own list, else their role's. */
export function rightsOf(user: { role?: string | null; factoryRights?: string[] | null } | null | undefined): Right[] {
  if (!user) return [];
  if (user.role === "admin") return ALL;
  if (user.factoryRights) return user.factoryRights.filter(isRight);
  return ROLE_RIGHTS[user.role ?? "viewer"] ?? [];
}

export const can = (user: Parameters<typeof rightsOf>[0], right: Right) => rightsOf(user).includes(right);

export const NO_RIGHT = (right: Right) => `You can view this, but not change it: ask an admin for the ${RIGHTS.find((r) => r.key === right)!.label} right.`;
