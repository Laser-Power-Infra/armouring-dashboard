import type { Permission } from "@/lib/access/roles";

/** The admin pages in the account menu, each for those with its permission (lib/access/roles.ts, as proxy.ts checks). */
export const ADMIN_LINKS: readonly { href: string; label: string; permission: Permission }[] = [
  { href: "/admin/feedback", label: "Feedback", permission: "edit.users" },
  { href: "/admin/assistant", label: "Unanswered questions", permission: "edit.users" },
  { href: "/admin/users", label: "Users", permission: "edit.users" },
  { href: "/admin/usage", label: "Usage log", permission: "view.usage" },
];
