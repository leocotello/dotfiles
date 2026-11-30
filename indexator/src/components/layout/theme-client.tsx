"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Monitor, Moon, Sun } from "lucide-react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { DEFAULT_THEME, type Theme } from "@/lib/domain/preferences";

import {
  isTheme,
  THEME_COLOR,
  THEME_COOKIE,
  THEME_COOKIE_MAX_AGE,
  type ResolvedTheme,
} from "./theme";

const CHANGE_EVENT = "indexator:themechange";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function readPreference(): Theme {
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));
  const value = match ? decodeURIComponent(match[1]) : null;
  return isTheme(value) ? value : DEFAULT_THEME;
}

function resolve(preference: Theme): ResolvedTheme {
  if (preference !== "system") return preference;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function apply(preference: Theme) {
  const root = document.documentElement;
  const resolved = resolve(preference);
  if (root.dataset.theme !== resolved) {
    // Switch in one frame: without this every element would animate its colours separately.
    const freeze = document.createElement("style");
    freeze.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.appendChild(freeze);
    root.dataset.theme = resolved;
    void root.offsetHeight;
    requestAnimationFrame(() => freeze.remove());
  }
  root.dataset.themePreference = preference;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = THEME_COLOR[resolved];
  }
}

/**
 * Changes the theme for this browser: persists the preference, applies it immediately and tells
 * every `useTheme` subscriber. Call it from Settings after saving `preferences.theme`, too.
 */
export function setTheme(preference: Theme): void {
  document.cookie = `${THEME_COOKIE}=${encodeURIComponent(preference)}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`;
  apply(preference);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  window.addEventListener(CHANGE_EVENT, onChange);
  media.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    media.removeEventListener("change", onChange);
  };
}

/** The current preference and the theme it resolves to. Server render assumes the default theme. */
export function useTheme(): {
  preference: Theme;
  resolved: ResolvedTheme;
  setTheme: typeof setTheme;
} {
  const preference = useSyncExternalStore(subscribe, readPreference, () => DEFAULT_THEME);
  const resolved = useSyncExternalStore<ResolvedTheme>(
    subscribe,
    () => resolve(readPreference()),
    () => (DEFAULT_THEME === "dark" ? "dark" : "light"),
  );
  return { preference, resolved, setTheme };
}

/**
 * Mounted once in the root layout. Keeps `<html data-theme>` right after the inline script has
 * done the first paint: it follows the OS when the preference is "system", and re-applies the
 * attribute that React's development-mode remount strips from `<html>`. It also picks up a cookie
 * the server changed without a full page load (sign-in sets it from the saved preference, then
 * navigates client-side), checking on every route change.
 */
export function ThemeSync() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const preference = readPreference();
    if (document.documentElement.dataset.themePreference === preference) return;
    apply(preference);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [pathname]);

  useLayoutEffect(() => {
    apply(readPreference());
    const media = window.matchMedia(DARK_QUERY);
    const onSystemChange = () => apply(readPreference());
    media.addEventListener("change", onSystemChange);
    return () => media.removeEventListener("change", onSystemChange);
  }, []);
  return null;
}

const OPTIONS = [
  { value: "light", label: <Sun aria-hidden />, ariaLabel: "Light" },
  { value: "dark", label: <Moon aria-hidden />, ariaLabel: "Dark" },
  { value: "system", label: <Monitor aria-hidden />, ariaLabel: "Match system" },
] as const;

export interface ThemeToggleProps {
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
}

/** Light / dark / system switch. */
export function ThemeToggle({ size = "sm", fullWidth = false, className }: ThemeToggleProps) {
  const { preference } = useTheme();
  return (
    <SegmentedControl
      aria-label="Theme"
      size={size}
      fullWidth={fullWidth}
      className={className}
      options={OPTIONS}
      value={preference}
      onValueChange={setTheme}
    />
  );
}
