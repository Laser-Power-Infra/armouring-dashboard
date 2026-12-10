"use client";

import { Settings2, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, IconButton } from "@/components/table/ui";

// Apple's drawer/sheet spring is damping 0.8; a button-opened sheet carries no flick, so it settles without overshoot.
const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;

/**
 * A side sheet for a page's setup (rules, contacts): the page shows its work, setup is one button away
 * (user, 10-Dec-26). Native <dialog>: focus stays inside, Escape and the scrim close it. Enters from the right and
 * leaves the same way (spatial consistency); reduced motion fades instead.
 */
export function SettingsSheet({ title = "Settings", label = "Settings", children }: { title?: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);

  return (
    <>
      <Button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        <Settings2 className="size-3.5" aria-hidden />
        {label}
      </Button>
      <dialog
        ref={ref}
        aria-label={title}
        onCancel={(e) => {
          e.preventDefault(); // Escape: animate out first, then close
          setOpen(false);
        }}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-transparent"
      >
        <AnimatePresence onExitComplete={() => ref.current?.close()}>
          {open && (
            <>
              <motion.div
                key="scrim"
                aria-hidden
                className="scrim pointer-events-none fixed inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0.15 : 0.25 }}
              />
              <motion.section
                key="sheet"
                className="dlg fixed inset-y-0 right-0 flex w-[min(32rem,100vw)] flex-col"
                style={{ transition: "none" }}
                initial={reduce ? { opacity: 0 } : { x: "100%" }}
                animate={reduce ? { opacity: 1 } : { x: 0 }}
                exit={reduce ? { opacity: 0 } : { x: "100%" }}
                transition={reduce ? { duration: 0.15 } : SPRING}
              >
                <header className="flex h-14 shrink-0 items-center gap-2 border-b px-5">
                  <h2 className="flex-1 text-lg font-semibold">{title}</h2>
                  <IconButton label="Close" onClick={() => setOpen(false)}>
                    <X className="size-4" />
                  </IconButton>
                </header>
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">{children}</div>
              </motion.section>
            </>
          )}
        </AnimatePresence>
      </dialog>
    </>
  );
}
