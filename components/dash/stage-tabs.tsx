"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BRAND } from "@/components/flow/theme";
import { locate, samePageOn, SIDE_TABS, sideTabOf, stageHref, stages, subHref } from "@/lib/nav";
import { PLANTS, type PlantId } from "@/lib/plants";

// The blue top bar (tender executive dashboard v3 shell): logo, the 8 stages (level 1, the Business Flow). The marker slides
// between stages on a spring. Level 2 is the sidebar, level 3 the page's tab row (sidebar.tsx).
// Critically damped (Apple: damping 1.0, response ~0.4): a tap carries no momentum, so the marker settles without overshoot.
const SLIDE = { type: "spring", bounce: 0, duration: 0.4 } as const;
const STAGE = "press ease-move relative flex h-12 shrink-0 items-center px-3 text-md";

/** The 8 stages. Production also picks the plant: the two plants' data never mix. */
export function StageTabs({ plant, query = "", account }: { plant: PlantId; query?: string; account: ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { stage } = locate(plant, pathname);
  const side = sideTabOf(plant, pathname);
  // The chosen card version stays chosen when moving to the Cards tab.
  const href = (path: string) => (path.endsWith("/cards/production") ? `${path}${query}` : path);
  return (
    <div className="bg-accent text-on-accent">
      <div className="flex h-12 items-center gap-1 px-3">
        <Link href={`/${plant}/club-run`} aria-label="Home" className="mr-3 flex shrink-0 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logo} alt="Laser Power & Infra" height={28} className="h-7 w-auto rounded-sm bg-white px-1.5 py-0.5" referrerPolicy="no-referrer" />
        </Link>
        <nav aria-label="Stages" className="flex min-w-0 flex-1 items-center overflow-x-auto">
          {stages(plant).map((s) => {
            const on = s.key === stage?.key;
            return (
              <Link key={s.key} href={href(stageHref(plant, s))} aria-current={on ? "page" : undefined} className={`${STAGE} ${on ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}>
                {s.label}
                {on && <motion.span layoutId="stage-marker" transition={reduceMotion ? { duration: 0 } : SLIDE} className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-white" />}
              </Link>
            );
          })}
          {SIDE_TABS.map((t, i) => (
            <Link key={t.path} href={subHref(plant, t)} aria-current={side === t ? "page" : undefined} className={`${STAGE} ${i === 0 ? "ml-auto" : ""} ${side === t ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        {stage?.key === "production" && (
          <span role="group" aria-label="Plant" className="ml-2 flex shrink-0 gap-0.5 rounded-sm bg-black/20 p-0.5">
            {Object.values(PLANTS).map((p) => (
              <Link
                key={p.id}
                href={p.id === plant ? pathname : samePageOn(p.id, plant, pathname)}
                aria-current={p.id === plant ? "true" : undefined}
                className={`press ease-move inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-sm ${p.id === plant ? "bg-white font-semibold text-accent-ink" : "text-white/75 hover:text-white"}`}
              >
                {p.name}
                {p.status === "demo" && <span className="rounded-full bg-bad px-1.5 text-3xs font-semibold text-white">Demo</span>}
              </Link>
            ))}
          </span>
        )}
        {/* A light-surface button: it needs ink, not the bar's white. */}
        <span className="ml-2 shrink-0 text-ink">{account}</span>
      </div>
    </div>
  );
}
