import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AssistantWidget } from "@/components/assistant/widget";
import { ReadSelection } from "@/components/read-selection";

// Inter is the one family on every device, so the projector, laptops and phones render the same.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Businessflow Dashboard", template: "%s · Businessflow Dashboard" },
  description: "Businessflow Dashboard – Laser Power & Infra: enquiry to payment, Kharagpur and Dhulagori",
};

export const viewport: Viewport = {
  themeColor: "#f5f5f7",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        {children}
        <AssistantWidget />
        <ReadSelection />
      </body>
    </html>
  );
}
