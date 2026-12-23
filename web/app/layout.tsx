import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai_Looped } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { THEME_COOKIE, readTheme } from "@/lib/v3/theme";

import "./globals.css";
// The third-generation tokens and element defaults, scoped under `.v3` so the
// screens that have not moved yet keep reading globals.css (ADR-147).
import "./ui/v3/tokens.css";
import "./ui/v3/base.css";
import "./ui/v3/components.css";
import "./ui/v3/phone.css";
import "./work/work.css";

// Self-hosted at build time by Next, so a plant network with no internet still
// serves it: nothing is fetched from Google when a page loads. One looped Thai
// family for headings, text and figures (REQ-G-06, ADR-158).
const thai = Noto_Sans_Thai_Looped({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "แจ้งซ่อมล่วงหน้า",
  description: "ใบงานซ่อมบำรุงที่บอกว่าซ่อมอะไร ทำไมต้องซ่อม และซ่อมอย่างไร",
  applicationName: "แจ้งซ่อมล่วงหน้า",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Not locked: a technician reading a torque value on a phone has to be able
  // to zoom in on it.
  maximumScale: 5,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15181a" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Read here so the first paint is already in the reader's theme; unset, the device decides.
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="th" className={thai.variable} data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
