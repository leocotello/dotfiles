import { DEFAULT_THEME, THEMES, type Theme } from "@/lib/domain/preferences";

/**
 * Theme plumbing shared by the server (root layout) and the client (toggle).
 *
 * The preference (`light` | `dark` | `system`) lives in a cookie so that both this script and,
 * if ever needed, the server can read it. `<html data-theme>` always holds the *resolved* theme
 * (`light` or `dark`) — that is what the tokens in globals.css key on — and
 * `<html data-theme-preference>` holds what the user picked.
 */

export const THEME_COOKIE = "theme";

/** One year. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** localStorage key remembering that the demo-data notice is collapsed (phones only). */
export const DEMO_BANNER_STORAGE_KEY = "demo-banner";

/** Browser-chrome colours (`<meta name="theme-color">`): the paper token of each theme. */
export const THEME_COLOR = { light: "#fbfaf7", dark: "#111316" } as const;

export type ResolvedTheme = keyof typeof THEME_COLOR;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/**
 * Runs in `<head>` before first paint (see the root layout), so the page never flashes the wrong
 * theme. Must stay dependency-free, synchronous and tiny. It also restores the collapsed state of
 * the demo-data notice, for the same no-flash reason.
 */
export const themeInitScript = `(function(){try{var d=document.documentElement,m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/),p=m?decodeURIComponent(m[1]):"";if(${JSON.stringify(THEMES)}.indexOf(p)<0)p="${DEFAULT_THEME}";var r=p==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p;d.setAttribute("data-theme",r);d.setAttribute("data-theme-preference",p);if(localStorage.getItem("${DEMO_BANNER_STORAGE_KEY}")==="collapsed")d.setAttribute("data-demo-banner","collapsed")}catch(e){}})()`;
