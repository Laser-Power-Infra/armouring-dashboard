import type { CSSProperties } from "react";

// Business Flow theme (baseline "Theme", from laserpowerinfra.com). Applied as CSS variables on the Business Flow
// wrapper only (app/flow/layout.tsx), so the Kharagpur and Dhulagori pages keep the app's own look.
//
// Brand red is an accent (header stripe, logo side), never a status. Red flags use --critical, a deeper red on its own
// tinted background, always with a word and an icon, so a flag never reads as branding and branding never as a flag.
export const BRAND = {
  red: "#E9232E",
  navy: "#1F2531",
  blue: "#303889",
  white: "#FFFFFF",
  logo: "https://laserpowerinfra.com/wp-content/uploads/2025/09/lpi-logo.png",
} as const;

export const flowThemeStyle = {
  "--brand-red": BRAND.red,
  "--navy": BRAND.navy,
  "--brand-blue": BRAND.blue,
  // Links, active tabs, focus rings and headings use the brand blue inside Business Flow.
  "--primary": BRAND.blue,
  "--primary-tint": "#eaebf6",
  // Status colours: distinct from the brand red (darker, on a tint, with words and icons).
  "--critical": "#a4161a",
  "--critical-bg": "#fdecec",
  "--warning": "#9a4a00",
  "--warning-bg": "#fff3e0",
  "--good": "#1e7a34",
  "--good-bg": "#e7f5ea",
  "--surface": BRAND.white,
  fontFamily: "var(--font-manrope), Arial, Helvetica, sans-serif",
  background: BRAND.white,
} as CSSProperties;
