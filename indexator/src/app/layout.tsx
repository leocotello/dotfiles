import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";

import { BRAND_NAME, BRAND_TAGLINE } from "@/components/brand/brand-colors";
import { THEME_COLOR, themeInitScript } from "@/components/layout/theme";
import { ThemeSync } from "@/components/layout/theme-client";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { env } from "@/lib/config/env";
import { DEFAULT_THEME } from "@/lib/domain/preferences";

import { instrumentSerif, instrumentSerifExt } from "./fonts";
import "./globals.css";

const DESCRIPTION =
  "Build a stock index around any idea, track how it performs, and share it. Indexator is a social platform for custom, thematic stock baskets.";

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  applicationName: BRAND_NAME,
  title: {
    default: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
    template: `%s · ${BRAND_NAME}`,
  },
  description: DESCRIPTION,
  appleWebApp: { capable: true, title: BRAND_NAME, statusBarStyle: "default" },
  formatDetection: { telephone: false, address: false, email: false },
  openGraph: {
    type: "website",
    siteName: BRAND_NAME,
    title: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${BRAND_NAME} — ${BRAND_TAGLINE}` }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  // The default theme's paper colour; ThemeSync corrects it when another theme is active.
  themeColor: THEME_COLOR[DEFAULT_THEME === "dark" ? "dark" : "light"],
};

/**
 * The root layout is a fully static shell: fonts, theme bootstrap, and the global providers.
 * Nothing here may read cookies or the session (see `themeInitScript` for how the theme is
 * applied before first paint without doing so).
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme={DEFAULT_THEME === "dark" ? "dark" : "light"}
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} ${instrumentSerif.variable} ${instrumentSerifExt.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
        {/* It reads the pathname, which is request data on dynamic routes. */}
        <Suspense fallback={null}>
          <ThemeSync />
        </Suspense>
      </body>
    </html>
  );
}
