"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";

/** Ready dates from the day's stored Club & Run snapshot, or worked out now from the current plan; Refresh re-reads it. */
export function PlanToggle({ live }: { live: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const go = (on: boolean) => {
    const q = new URLSearchParams(params.toString());
    if (on) q.set("plan", "live");
    else q.delete("plan");
    start(() => router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false }));
  };
  return (
    <div className="flex flex-wrap items-center gap-3 text-label">
      <Checkbox label="Today's plan" title="Use the current Club & Run plan, with today's changes, instead of the morning snapshot" checked={live} disabled={pending} onChange={(e) => go(e.target.checked)} />
      <Button variant="quiet" loading={pending} onClick={() => start(() => router.refresh())}>
        Refresh
      </Button>
    </div>
  );
}
