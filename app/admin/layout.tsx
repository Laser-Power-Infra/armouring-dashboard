import Link from "next/link";
import { AccountMenu } from "@/components/dash/account-menu";
import { ADMIN_LINKS } from "@/components/dash/admin-links";
import { MainNav } from "@/components/dash/main-nav";

// Admin pages (proxy.ts keeps /admin to signed-in admins): the app's top bar, then the admin pages as a second row.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line-2 bg-surface">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <span className="hidden text-body font-semibold sm:inline">Kharagpur</span>
          <MainNav />
          <div className="ml-auto flex items-center gap-2">
            <AccountMenu />
          </div>
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {ADMIN_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex h-7 shrink-0 items-center rounded-control px-2.5 text-caption text-ink-2 hover:bg-ground hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="overflow-x-auto p-4 sm:p-6">{children}</main>
    </>
  );
}
