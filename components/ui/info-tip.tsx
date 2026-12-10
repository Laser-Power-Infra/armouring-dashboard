"use client";

import { Info } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { Popover } from "@/components/table/ui";

// Critically damped (Apple: damping 1.0, response ~0.3): a popover that just appears has no momentum to overshoot with.
const SPRING = { type: "spring", bounce: 0, duration: 0.3 } as const;

/**
 * The explanation behind a title, one tap away (user, 10-Dec-26: titles stay, explanations move into an info icon).
 * Anchored to the icon and grows out of it; reduced motion gets a plain fade.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <Popover
      label={`About ${label}`}
      trigger={{
        content: <Info className="size-4" aria-hidden />,
        className: "press inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink-2 aria-expanded:bg-accent-soft aria-expanded:text-accent-ink",
      }}
      className="max-w-sm"
    >
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduce ? { duration: 0.15 } : SPRING}
        style={{ transformOrigin: "top left" }}
        className="text-md leading-relaxed text-ink-2"
      >
        {children}
      </motion.div>
    </Popover>
  );
}
