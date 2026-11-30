import Link from "next/link";

import { LogoMark } from "@/components/brand/logo";
import { BRAND_NAME, BRAND_TAGLINE } from "@/components/brand/brand-colors";
import { Disclaimer } from "@/components/ui/disclaimer";
import { cn } from "@/lib/utils/cn";

import { FOOTER_LINKS } from "./nav";
import { ThemeToggle } from "./theme-client";

/** The footer of every page: the standing disclosure and the about / legal links. */
export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer data-slot="site-footer" className={cn("border-line border-t", className)}>
      <div className="px-gutter mx-auto flex w-full max-w-(--content-max) flex-col gap-6 py-8 lg:py-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between md:gap-12">
          <div className="flex max-w-2xl flex-col gap-3">
            <p className="text-ink flex items-center gap-2 text-sm font-medium">
              <LogoMark size={18} title={null} />
              {BRAND_NAME}
              <span className="text-ink-tertiary font-normal">{BRAND_TAGLINE}</span>
            </p>
            <Disclaimer preset="standing" />
          </div>
          <nav aria-label="About and legal" className="shrink-0">
            <ul className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3 md:grid-cols-2">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="focus-ring text-ink-secondary duration-fast hover:text-ink inline-flex h-8 items-center rounded-md text-sm transition-colors pointer-coarse:h-11"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center justify-between gap-4 lg:hidden">
          <span className="text-ink-secondary text-sm">Theme</span>
          <ThemeToggle size="md" />
        </div>
      </div>
    </footer>
  );
}
