import { CircleUser, Compass, House, LibraryBig, Plus, type LucideIcon } from "lucide-react";

export interface NavDestination {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes (besides `href`) under which this destination counts as current. */
  also?: readonly string[];
  /** The primary action: rendered as the emphasised button. */
  primary?: boolean;
}

/** The five destinations, in tab-bar order. Create sits in the middle of the tab bar. */
export const NAV_DESTINATIONS: readonly NavDestination[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/create", label: "Create", icon: Plus, primary: true },
  { href: "/library", label: "My Indices", icon: LibraryBig, also: ["/collections"] },
  { href: "/profile", label: "Profile", icon: CircleUser, also: ["/settings"] },
];

export const FOOTER_LINKS = [
  { href: "/about/methodology", label: "Methodology" },
  { href: "/about/data", label: "About the data" },
  { href: "/plans", label: "Plans" },
  { href: "/legal/disclaimer", label: "Disclaimer" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
] as const;

/** Whether `pathname` is inside a destination ("/" only matches itself). */
export function isCurrentDestination(
  destination: NavDestination,
  pathname: string | null,
): boolean {
  if (pathname === null) return false;
  if (destination.href === "/") return pathname === "/";
  return [destination.href, ...(destination.also ?? [])].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
