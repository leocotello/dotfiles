import Link from "next/link";

import { BrandPanel } from "@/components/auth/brand-panel";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-client";

const FOOTER_LINKS = [
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
] as const;

/**
 * Focused frame for sign-in, sign-up, password recovery and onboarding: no app chrome. Phones get
 * the logo and a centred card; from `lg` the brand panel takes the left half. Fully static —
 * pages put session reads inside their own Suspense boundaries.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-paper min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <a
        href="#main"
        className="focus-ring bg-surface text-ink z-popover fixed top-3 left-3 -translate-y-20 rounded-lg px-4 py-2 text-sm font-medium shadow-md focus-visible:translate-y-0"
      >
        Skip to content
      </a>
      <BrandPanel className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh" />
      <div className="px-gutter pt-safe pb-safe flex min-h-dvh flex-col">
        <header className="flex h-(--topbar-h) items-center lg:hidden">
          <Link
            href="/"
            aria-label="Indexator home"
            className="focus-ring hit-area text-ink -mx-1 inline-flex rounded-md p-1"
          >
            <Logo height={20} title={null} />
          </Link>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="flex flex-1 flex-col items-center justify-center py-6 sm:py-10 lg:py-16"
        >
          <div className="border-line bg-surface w-full max-w-[28rem] rounded-xl border p-5 shadow-xs sm:p-8 lg:max-w-[26rem] lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            {children}
          </div>
        </main>
        <footer className="text-ink-tertiary flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 text-sm">
          <nav aria-label="Legal">
            <ul className="flex items-center gap-5">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="focus-ring hover:text-ink duration-fast inline-flex h-8 items-center rounded-md transition-colors pointer-coarse:h-11"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeToggle />
        </footer>
      </div>
    </div>
  );
}
