"use client";

import { Suspense, use } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

import { isCurrentDestination, NAV_DESTINATIONS } from "./nav";

/*
 * Both navigations read the pathname, which is not known while a dynamic route is prerendered.
 * Each one therefore brings its own Suspense boundary whose fallback is the same markup with no
 * active item — the static shell is complete and nothing shifts when the active state arrives.
 * The viewer's username (a promise the shell starts, read inside the same boundary) lets Profile
 * light up on the viewer's own /u/<username>.
 */

/** Resolves to the signed-in viewer's username, or `null` for a guest. */
export type ViewerUsername = Promise<string | null>;

function useViewerUsername(viewer: ViewerUsername | undefined): string | null {
  return viewer ? use(viewer) : null;
}

function SidebarNavList({
  pathname,
  username = null,
}: {
  pathname: string | null;
  username?: string | null;
}) {
  const create = NAV_DESTINATIONS.find((destination) => destination.primary);
  return (
    <div className="flex flex-col gap-6">
      {create ? (
        <Link
          href={create.href}
          aria-current={isCurrentDestination(create, pathname, username) ? "page" : undefined}
          className={cn(
            buttonVariants({ variant: "primary", size: "md", fullWidth: true }),
            "justify-start gap-2.5 px-3",
          )}
        >
          <create.icon aria-hidden strokeWidth={2.25} />
          Create index
        </Link>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {NAV_DESTINATIONS.filter((destination) => !destination.primary).map((destination) => {
          const current = isCurrentDestination(destination, pathname, username);
          return (
            <li key={destination.href}>
              <Link
                href={destination.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-lg px-3 text-base font-medium focus-ring transition-colors duration-fast pointer-coarse:h-11",
                  current ? "bg-fill text-ink" : "text-ink-secondary hover:bg-fill hover:text-ink",
                )}
              >
                <destination.icon
                  aria-hidden
                  className={cn(
                    "size-[1.125rem] shrink-0",
                    current ? "text-ink" : "text-ink-tertiary",
                  )}
                  strokeWidth={current ? 2.25 : 2}
                />
                {destination.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CurrentSidebarNav({ viewer }: { viewer?: ViewerUsername }) {
  const pathname = usePathname();
  return <SidebarNavList pathname={pathname} username={useViewerUsername(viewer)} />;
}

/** Desktop sidebar: the Create button, then the other four destinations. */
export function SidebarNav({ viewer }: { viewer?: ViewerUsername }) {
  return (
    <Suspense fallback={<SidebarNavList pathname={null} />}>
      <CurrentSidebarNav viewer={viewer} />
    </Suspense>
  );
}

function BottomNavList({
  pathname,
  username = null,
}: {
  pathname: string | null;
  username?: string | null;
}) {
  return (
    <ul className="mx-auto grid h-(--bottomnav-h) max-w-lg grid-cols-5">
      {NAV_DESTINATIONS.map((destination) => {
        const current = isCurrentDestination(destination, pathname, username);
        return (
          <li key={destination.href} className="min-w-0">
            <Link
              href={destination.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "group relative flex h-full flex-col items-center justify-center gap-1 rounded-lg focus-ring -outline-offset-4 transition-colors duration-fast",
                current ? "text-ink" : "text-ink-tertiary",
              )}
            >
              {destination.primary ? (
                <span className="grid h-7 w-12 place-items-center rounded-full bg-accent text-on-accent shadow-xs transition-colors duration-fast group-active:bg-accent-pressed">
                  <destination.icon aria-hidden className="size-5" strokeWidth={2.5} />
                </span>
              ) : (
                <span className="grid h-7 place-items-center">
                  <destination.icon
                    aria-hidden
                    className="size-[1.375rem]"
                    strokeWidth={current ? 2.25 : 1.9}
                  />
                </span>
              )}
              <span
                className={cn(
                  "max-w-full truncate px-1 text-2xs leading-none font-medium",
                  destination.primary && !current && "text-ink-secondary",
                )}
              >
                {destination.label}
              </span>
              {current && !destination.primary ? (
                <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-ink" />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function CurrentBottomNav({ viewer }: { viewer?: ViewerUsername }) {
  const pathname = usePathname();
  return <BottomNavList pathname={pathname} username={useViewerUsername(viewer)} />;
}

/** Mobile tab bar: five destinations, Create emphasised in the middle. Fixed above the home indicator. */
export function BottomNav({ viewer }: { viewer?: ViewerUsername }) {
  return (
    <nav
      aria-label="Primary"
      data-bottom-nav
      data-keyboard-hide
      className="fixed inset-x-0 bottom-0 z-nav border-t border-line bg-paper px-safe pb-safe lg:hidden"
    >
      <Suspense fallback={<BottomNavList pathname={null} />}>
        <CurrentBottomNav viewer={viewer} />
      </Suspense>
    </nav>
  );
}
