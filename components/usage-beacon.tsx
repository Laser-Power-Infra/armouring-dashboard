"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// On every page (root layout): tells /api/usage which page was opened, for the usage log. Fire and forget: the page
// never waits for it, and a failure is ignored. The server logs signed-in readers only.
export function UsageBeacon() {
  const path = usePathname();
  useEffect(() => {
    if (!path) return;
    const body = JSON.stringify({ path });
    try {
      if (!navigator.sendBeacon?.("/api/usage", new Blob([body], { type: "application/json" }))) void fetch("/api/usage", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {}
  }, [path]);
  return null;
}
