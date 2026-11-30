import { Suspense } from "react";
import Link from "next/link";
import { Bell, Search } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

import { AccountArea, AccountAreaSkeleton } from "./account-area";
import { DemoDataBanner } from "./demo-data-banner";
import { BottomNav, SidebarNav } from "./primary-nav";
import { SearchTrigger } from "./search-trigger";
import { SiteFooter } from "./site-footer";
import { ThemeToggle } from "./theme-client";

const iconLink = cn(
  buttonVariants({ variant: "ghost", size: "md" }),
  "relative w-10 px-0 text-ink-secondary hover:text-ink pointer-coarse:w-11",
);

function SkipLink() {
  return (
    <a
      href="#main"
      className="bg-ink text-ink-inverse focus:z-tooltip sr-only rounded-lg px-4 py-2.5 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Skip to content
    </a>
  );
}

function HomeLink({ height }: { height: number }) {
  return (
    <Link
      href="/"
      aria-label="Indexator home"
      className="focus-ring hit-area text-ink -mx-1 inline-flex rounded-md px-1 py-1"
    >
      <Logo height={height} title={null} />
    </Link>
  );
}

function NotificationsLink({ badge }: { badge?: React.ReactNode }) {
  return (
    // No aria-label: the accessible name is the hidden text plus the badge's "N unread".
    <Link href="/notifications" className={iconLink}>
      <Bell aria-hidden />
      <span className="sr-only">Notifications</span>
      {badge}
    </Link>
  );
}

export interface AppShellProps {
  children: React.ReactNode;
  /**
   * Replaces the desktop search field (a link to /search with a ⌘K shortcut) — the slot for a
   * command palette.
   */
  search?: React.ReactNode;
  /**
   * Rendered inside the notifications link, which is `position: relative` — the slot for an
   * unread indicator (e.g. `<span className="absolute top-2 right-2 size-2 rounded-full bg-accent" />`).
   * It reads the session, so wrap it in `<Suspense>`.
   */
  notificationsBadge?: React.ReactNode;
}

/**
 * The application chrome. Everything here is a static shell except the two account areas, which
 * read the session inside their own Suspense boundaries.
 *
 * - ≥ 1024px: fixed sidebar (logo, Create, destinations, theme, account) and a sticky top bar
 *   (search, notifications) over a centred content column.
 * - < 1024px: sticky compact top bar and a fixed bottom tab bar; content is padded so the tab
 *   bar never covers it.
 * - The demo-data notice sits above the top bar in both, and the footer closes every page.
 */
export function AppShell({ children, search, notificationsBadge }: AppShellProps) {
  return (
    <div data-slot="app-shell" className="pb-chrome flex min-h-dvh flex-col lg:pl-(--sidebar-w)">
      <SkipLink />

      <aside className="z-nav border-line bg-paper pl-safe fixed inset-y-0 left-0 hidden w-(--sidebar-w) flex-col border-r lg:flex">
        <div className="flex h-(--topbar-h) shrink-0 items-center px-6">
          <HomeLink height={22} />
        </div>
        <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4">
          <SidebarNav />
        </nav>
        {/* Bottom-anchored: the account area grows upwards into free space, so nothing moves when the session resolves. */}
        <div className="shrink-0 p-3">
          <Suspense fallback={<AccountAreaSkeleton placement="sidebar" />}>
            <AccountArea placement="sidebar" />
          </Suspense>
        </div>
        <div className="border-line flex h-14 shrink-0 items-center justify-between gap-3 border-t px-5">
          <span className="text-ink-secondary text-sm">Theme</span>
          <ThemeToggle />
        </div>
      </aside>

      <div className="z-sticky bg-paper pt-safe sticky top-0">
        <DemoDataBanner />
        <header className="border-line border-b">
          <div className="px-gutter mx-auto flex h-(--topbar-h) max-w-(--content-max) items-center gap-2">
            <div className="flex flex-1 items-center lg:hidden">
              <HomeLink height={18} />
            </div>
            <div className="hidden flex-1 lg:block">{search ?? <SearchTrigger />}</div>
            <div className="flex items-center gap-0.5 lg:-mr-2.5">
              <Link href="/search" aria-label="Search" className={cn(iconLink, "lg:hidden")}>
                <Search aria-hidden />
              </Link>
              <NotificationsLink badge={notificationsBadge} />
              {/* Wide enough for "Sign in", so the icons do not move when the session resolves. */}
              <div className="flex min-w-[4.25rem] items-center justify-end lg:hidden">
                <Suspense fallback={<AccountAreaSkeleton placement="topbar" />}>
                  <AccountArea placement="topbar" />
                </Suspense>
              </div>
            </div>
          </div>
        </header>
      </div>

      <main id="main" tabIndex={-1} className="flex-1">
        {children}
      </main>

      <SiteFooter />
      <BottomNav />
    </div>
  );
}
