"use client";

import { useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/dash/glyph";
import { chunks, speechLang } from "@/lib/read-aloud";

// On every page (root layout): select any text and a "Read aloud" button appears above it. Browser speech: free, no key.
export function ReadSelection() {
  const [at, setAt] = useState<{ x: number; y: number; below: boolean; text: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    // Phones show their own copy menu above the selection, so the button goes below there.
    const touch = matchMedia("(pointer: coarse)").matches;
    const place = () => {
      const s = getSelection();
      const text = s?.toString().trim() ?? "";
      if (!s || s.rangeCount === 0 || text.length < 2) return setAt(null);
      const r = s.getRangeAt(0).getBoundingClientRect();
      if (!r.width && !r.height) return setAt(null);
      const below = touch || r.top < 48;
      setAt({ x: Math.min(Math.max(r.left + r.width / 2, 70), innerWidth - 70), y: below ? r.bottom + 8 : r.top - 8, below, text });
    };
    const later = () => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(place, 200);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAt(null);
    document.addEventListener("selectionchange", later);
    addEventListener("scroll", later, true);
    addEventListener("resize", later);
    addEventListener("keydown", esc);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("selectionchange", later);
      removeEventListener("scroll", later, true);
      removeEventListener("resize", later);
      removeEventListener("keydown", esc);
    };
  }, []);

  const toggle = () => {
    speechSynthesis.cancel();
    if (playing || !at) return setPlaying(false);
    const lang = speechLang(at.text);
    const parts = chunks(at.text);
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = lang;
      if (i === parts.length - 1) u.onend = u.onerror = () => setPlaying(false);
      speechSynthesis.speak(u);
    });
    setPlaying(parts.length > 0);
  };

  if (!at && !playing) return null;
  return (
    <button
      type="button"
      // Keeps the text selected: a normal press on a button clears the selection.
      onPointerDown={(e) => e.preventDefault()}
      onClick={toggle}
      style={at ? { left: at.x, top: at.y } : { left: "50%", bottom: 16 }}
      className={`no-print fixed z-50 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-control bg-ink px-2.5 text-label font-medium whitespace-nowrap text-white shadow-[0_8px_28px_rgb(0_0_0/0.14)] hover:bg-[color-mix(in_srgb,var(--ink),white_12%)] ${at && !at.below ? "-translate-y-full" : ""}`}
    >
      <Glyph name={playing ? "stop" : "speaker"} size={15} />
      {playing ? "Stop reading" : "Read aloud"}
    </button>
  );
}
