"use client";

import { useTransition } from "react";
import { setFlowView } from "@/app/flow/actions";
import { FLOW_VIEWS, type FlowView } from "@/components/flow/views";

/** The view switch in the Business Flow header. Phase A only remembers the choice; the views come later. */
export function ViewSwitch({ view }: { view: FlowView }) {
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-1.5 text-caption text-white/80" title="How much the pages show. Each view's own layout comes in a later step.">
      View
      <select
        value={view}
        disabled={pending}
        aria-busy={pending || undefined}
        onChange={(e) => {
          const v = e.target.value;
          start(() => setFlowView(v));
        }}
        className="h-8 rounded-control border border-white/25 bg-white/10 px-2 text-label text-white [&>option]:text-ink"
      >
        {FLOW_VIEWS.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
