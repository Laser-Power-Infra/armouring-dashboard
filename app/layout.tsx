import type { Metadata, Viewport } from "next";
import { Geist_Mono, Manrope, Noto_Sans } from "next/font/google";
import "./globals.css";
import { AssistantWidget } from "@/components/assistant/widget";
import { ReadSelection } from "@/components/read-selection";
import { UsageBeacon } from "@/components/usage-beacon";

// The v3 design system's faces (app/v3.css): Noto Sans for text, Manrope for headings and figures, Geist Mono for identifiers.
const noto = Noto_Sans({ variable: "--font-noto", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Businessflow Dashboard", template: "%s · Businessflow Dashboard" },
  description: "Businessflow Dashboard – Laser Power & Infra: enquiry to payment, Kharagpur and Dhulagori",
};

export const viewport: Viewport = {
  themeColor: "#1e3a8a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${noto.variable} ${manrope.variable} ${geistMono.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* The sidebar's collapsed state, before paint (components/dash/sidebar.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("sidebar")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}` }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <AssistantWidget />
        <ReadSelection />
        <UsageBeacon />
      </body>
    </html>
  );
}
