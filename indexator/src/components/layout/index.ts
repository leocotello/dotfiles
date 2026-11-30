/**
 * App chrome and page scaffolding.
 *
 *   import { PageContainer, PageSection } from "@/components/layout";
 *
 * - `AppShell`                      — sidebar / top bar / tab bar / footer (used once, in `(app)/layout.tsx`)
 * - `PageContainer`, `PageSection`  — the frame and rhythm of every page
 * - `StatusScreen`                  — full-page not-found / error screens
 * - `ThemeToggle`, `useTheme`, `setTheme` — theme switching (client)
 * - `DemoDataBanner`, `SiteFooter`  — for layouts outside the app shell (e.g. the auth pages)
 */

export { AppShell, type AppShellProps } from "./app-shell";
export { DemoDataBanner } from "./demo-data-banner";
export { PageContainer, PageSection, type PageContainerProps } from "./page";
export { SiteFooter } from "./site-footer";
export { StatusScreen, type StatusScreenProps } from "./status-screen";
export { setTheme, ThemeToggle, useTheme, type ThemeToggleProps } from "./theme-client";
export { THEME_COLOR, THEME_COOKIE } from "./theme";
