"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";

/** Ready dates from the day's stored Club & Run snapshot, or worked out now from the current plan; Refresh re-reads it. */
export function PlanToggle({ live, asOf }: { live: boolean; asOf: string }) {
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
      <Checkbox label="Use the current plan (changes made today)" checked={live} disabled={pending} onChange={(e) => go(e.target.checked)} />
      <Button variant="secondary" loading={pending} onClick={() => start(() => router.refresh())}>
        Refresh
      </Button>
      <span className="text-ink-2">Ready dates {live ? "worked out" : "from the snapshot of"} {asOf}.</span>
    </div>
  );
}
