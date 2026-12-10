"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BRAND } from "@/components/flow/theme";
import { locate, samePageOn, SIDE_TABS, stageHref, stages, subHref } from "@/lib/nav";
import { PLANTS, type PlantId } from "@/lib/plants";

// The blue top bar (tender executive dashboard v3 shell): logo, the 8 stages (level 1), then the active stage's sub-tabs
// (level 2) on the bar's second row. The marker slides between stages on a spring. Level 3 is the sidebar (sidebar.tsx).
// Critically damped (Apple: damping 1.0, response ~0.4): a tap carries no momentum, so the marker settles without overshoot.
const SLIDE = { type: "spring", bounce: 0, duration: 0.4 } as const;
const STAGE = "press ease-move relative flex h-12 shrink-0 items-center px-3 text-md";
const SUB = "press ease-move inline-flex h-7 shrink-0 items-center rounded-sm px-2.5 text-md";

/** The 8 stages and their sub-tabs. Production also picks the plant: the two plants' data never mix. */
export function StageTabs({ plant, query = "", account }: { plant: PlantId; query?: string; account: ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { stage, sub } = locate(plant, pathname);
  const side = SIDE_TABS.find((t) => pathname.startsWith(`/${plant}${t.path}`));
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
            <Link key={t.path} href={`/${plant}${t.path}`} aria-current={side === t ? "page" : undefined} className={`${STAGE} ${i === 0 ? "ml-auto" : ""} ${side === t ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        {/* A light-surface button: it needs ink, not the bar's white. */}
        <span className="ml-2 shrink-0 text-ink">{account}</span>
      </div>
      {/* Always drawn, so the bar keeps one height (--topbar-h) and the sidebar starts under it. */}
      <nav aria-label={stage ? `${stage.label.replace(/^\d+ /, "")} pages` : "Pages"} className="flex h-10 items-center gap-1 overflow-x-auto bg-black/15 px-3">
        {stage?.key === "production" && (
          <span role="group" aria-label="Plant" className="mr-2 flex shrink-0 gap-0.5 rounded-sm bg-black/20 p-0.5">
            {Object.values(PLANTS).map((p) => (
              <Link
                key={p.id}
                href={p.id === plant ? pathname : samePageOn(p.id, plant, pathname)}
                aria-current={p.id === plant ? "true" : undefined}
                className={`press ease-move inline-flex h-6 items-center gap-1.5 rounded-sm px-2 text-sm ${p.id === plant ? "bg-white font-semibold text-accent-ink" : "text-white/75 hover:text-white"}`}
              >
                {p.name}
                {p.status === "demo" && <span className="rounded-full bg-bad px-1.5 text-3xs font-semibold text-white">Demo</span>}
              </Link>
            ))}
          </span>
        )}
        {stage?.subs.map((t) => (
          <Link key={t.path} href={href(subHref(plant, t))} aria-current={t === sub ? "page" : undefined} className={`${SUB} ${t === sub ? "bg-white/15 font-medium text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
