/**
 * Open-redirect protection. Pure and safe to import from client code
 * (`import { safeRedirectPath } from "@/lib/auth/redirect"`).
 */

const PLACEHOLDER_ORIGIN = "http://indexator.invalid";
const MAX_LENGTH = 2048;

/**
 * Returns `value` when it is a same-origin relative path ("/library?tab=saved"), otherwise
 * `fallback`. Rejects non-strings, absolute and protocol-relative URLs ("//host", "/\\host"),
 * backslashes, control characters and anything that resolves to another origin.
 */
export function safeRedirectPath(value: unknown, fallback: string = "/"): string {
  if (typeof value !== "string") return fallback;
  if (value.length === 0 || value.length > MAX_LENGTH) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  // Browsers treat "\" like "/", so "/\evil.com" would become protocol-relative.
  if (value.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  let url: URL;
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== PLACEHOLDER_ORIGIN) return fallback;
  const path = `${url.pathname}${url.search}${url.hash}`;
  return path.startsWith("//") ? fallback : path;
}

/** `/sign-in`, carrying the page to return to when it is not the home page. */
export function signInPath(next?: string | null): string {
  const target = safeRedirectPath(next, "/");
  return target === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(target)}`;
}

/** `/onboarding`, carrying the page to continue to afterwards when it is not the home page. */
export function onboardingPath(next?: string | null): string {
  const target = safeRedirectPath(next, "/");
  return target === "/" ? "/onboarding" : `/onboarding?next=${encodeURIComponent(target)}`;
}
