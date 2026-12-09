import { Manrope } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/dash/account-menu";
import { FlowNav } from "@/components/flow/flow-nav";
import { BRAND, flowThemeStyle } from "@/components/flow/theme";
import { ViewSwitch } from "@/components/flow/view-switch";
import { PLANTS } from "@/lib/plants";
import { flowView } from "./_view";

// Business Flow (company level, baseline "Screens"): its own theme from laserpowerinfra.com, scoped to this wrapper so
// the Kharagpur and Dhulagori pages look as before. Top bar: Business Flow | Kharagpur | Dhulagori.
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${manrope.variable} flex flex-1 flex-col text-ink`} style={flowThemeStyle}>
      <header className="sticky top-0 z-20 print:hidden">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 bg-(--navy) px-4 py-2 text-white sm:px-6">
          <Link href="/flow" className="flex shrink-0 items-center gap-2.5" aria-label="Business Flow home">
            {/* Plain <img>: a remote next/image would need next.config changes. The logo sits on white, as on the website. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND.logo} alt="Laser Power & Infra" height={28} className="h-7 w-auto rounded-sm bg-white px-1.5 py-0.5" referrerPolicy="no-referrer" />
          </Link>
          <nav aria-label="Company and plants" className="flex shrink-0 gap-0.5 rounded-control bg-white/10 p-0.5">
            <Link href="/flow" aria-current="true" className="inline-flex h-7 items-center rounded-control bg-white px-2.5 text-label font-semibold text-(--navy)">
              Business Flow
            </Link>
            {Object.values(PLANTS).map((p) => (
              <Link key={p.id} href={`/${p.id}/club-run`} className="inline-flex h-7 items-center rounded-control px-2.5 text-label text-white/80 hover:bg-white/10 hover:text-white">
                {p.name}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Suspense fallback={null}>
              <CurrentView />
            </Suspense>
            <Suspense fallback={null}>
              <AccountMenu />
            </Suspense>
          </div>
        </div>
        {/* Brand red as an accent stripe only: never on a status. */}
        <div aria-hidden className="h-1 bg-(--brand-red)" />
        <div className="border-b border-line-2 bg-surface">
          <FlowNav />
        </div>
      </header>
      {children}
    </div>
  );
}

async function CurrentView() {
  return <ViewSwitch view={await flowView()} />;
}
