import { CircleUser, Compass, House, LibraryBig, Plus, type LucideIcon } from "lucide-react";

export interface NavDestination {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes (besides `href`) under which this destination counts as current. */
  also?: readonly string[];
  /** The primary action: rendered as the emphasised button. */
  primary?: boolean;
  /** The viewer's own public profile (`/u/<username>`) also counts as current. */
  ownProfile?: boolean;
}

/** The five destinations, in tab-bar order. Create sits in the middle of the tab bar. */
export const NAV_DESTINATIONS: readonly NavDestination[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/create", label: "Create", icon: Plus, primary: true },
  // Not "/collections": a collection page may be someone else's, and the shell cannot tell cheaply.
  { href: "/library", label: "My Indices", icon: LibraryBig },
  { href: "/profile", label: "Profile", icon: CircleUser, also: ["/settings"], ownProfile: true },
];

export const FOOTER_LINKS = [
  { href: "/about/methodology", label: "Methodology" },
  { href: "/about/data", label: "About the data" },
  { href: "/plans", label: "Plans" },
  { href: "/legal/disclaimer", label: "Disclaimer" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
] as const;

/**
 * Whether `pathname` is inside a destination ("/" only matches itself). `viewerUsername` (the
 * signed-in viewer, `null` for a guest or while unknown) makes the viewer's own `/u/<username>`
 * count for Profile; someone else's profile matches nothing.
 */
export function isCurrentDestination(
  destination: NavDestination,
  pathname: string | null,
  viewerUsername: string | null = null,
): boolean {
  if (pathname === null) return false;
  if (destination.href === "/") return pathname === "/";
  const own = destination.ownProfile && viewerUsername ? [`/u/${viewerUsername}`] : [];
  return [destination.href, ...(destination.also ?? []), ...own].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
