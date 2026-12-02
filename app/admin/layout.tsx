import Link from "next/link";
import { AccountMenu } from "@/components/dash/account-menu";
import { ADMIN_LINKS } from "@/components/dash/admin-links";
import { MainNav } from "@/components/dash/main-nav";

// Admin pages (proxy.ts keeps /admin to signed-in admins): the app's top bar, then the admin pages as a second row.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line-2 bg-surface">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
          <MainNav plant="kgp" />
          <div className="flex items-center gap-2">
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
