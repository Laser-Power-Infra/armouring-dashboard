"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { locate, samePageOn, SIDE_TABS, stageHref, stages, subHref } from "@/lib/nav";
import { PLANTS, type PlantId } from "@/lib/plants";

// As the tender executive dashboard's v3 stage tabs (components/v3/shell/app-shell.tsx): the marker slides between tabs on a spring.
const TAB = "relative flex h-10 shrink-0 items-center px-3 text-md";
const SLIDE = { type: "spring", bounce: 0.2, duration: 0.5 } as const;
const SUB = "press ease-move inline-flex h-8 shrink-0 items-center rounded-sm px-2.5 text-md";
const subClass = (on: boolean) => `${SUB} ${on ? "bg-accent-soft font-medium text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink"}`;

/** The 8 stages, then the active stage's sub-tabs. Production also picks the plant: the two plants' data never mix. */
export function StageTabs({ plant, query = "" }: { plant: PlantId; query?: string }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { stage, sub } = locate(plant, pathname);
  const side = SIDE_TABS.find((t) => pathname.startsWith(`/${plant}${t.path}`));
  // The chosen card version stays chosen when moving to the Cards tab.
  const href = (path: string) => (path.endsWith("/cards/production") ? `${path}${query}` : path);
  return (
    <>
      <nav aria-label="Stages" className="flex shrink-0 items-center overflow-x-auto border-b border-line bg-surface px-3">
        {stages(plant).map((s) => {
          const on = s.key === stage?.key;
          return (
            <Link key={s.key} href={href(stageHref(plant, s))} aria-current={on ? "page" : undefined} className={`press ease-move ${TAB} ${on ? "font-semibold text-accent-ink" : "text-ink-2 hover:text-ink"}`}>
              {s.label}
              {on && <motion.span layoutId="stage-marker" transition={reduceMotion ? { duration: 0 } : SLIDE} className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
            </Link>
          );
        })}
        {SIDE_TABS.map((t, i) => (
          <Link key={t.path} href={`/${plant}${t.path}`} aria-current={side === t ? "page" : undefined} className={`press ease-move ${TAB} ${i === 0 ? "ml-auto" : ""} ${side === t ? "font-semibold text-accent-ink" : "text-ink-2 hover:text-ink"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {stage && (
        <nav aria-label={`${stage.label.replace(/^\d+ /, "")} pages`} className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-1.5">
          {stage.key === "production" && (
            <span role="group" aria-label="Plant" className="mr-2 flex shrink-0 gap-0.5 rounded-sm bg-sunken p-0.5">
              {Object.values(PLANTS).map((p) => (
                <Link
                  key={p.id}
                  href={p.id === plant ? pathname : samePageOn(p.id, plant, pathname)}
                  aria-current={p.id === plant ? "true" : undefined}
                  className={`press ease-move inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-md ${p.id === plant ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
                >
                  {p.name}
                  {p.status === "demo" && <span className="rounded-full bg-bad px-1.5 text-3xs font-semibold text-white">Demo</span>}
                </Link>
              ))}
            </span>
          )}
          {stage.subs.map((t) => (
            <Link key={t.path} href={href(subHref(plant, t))} aria-current={t === sub ? "page" : undefined} className={subClass(t === sub)}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
