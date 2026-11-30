import { AppShell } from "@/components/layout/app-shell";

/**
 * Everything inside the main application chrome (sidebar on desktop, tab bar on phones).
 * The shell is static; pages below put their own data-reading components inside Suspense.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
