/**
 * The thin Next.js layer over the session service: reading and writing the session cookie and
 * reading request metadata. Everything that touches `cookies()` / `headers()` lives here.
 */

import "server-only";

import { cookies, headers } from "next/headers";

import { isProduction } from "@/lib/config/env";
import { resolvePreferences, THEME_COOKIE, THEME_COOKIE_MAX_AGE } from "@/lib/domain/preferences";

/** `__Host-` pins the cookie to this exact origin over HTTPS; it needs `Secure`, so production only. */
export const SESSION_COOKIE = isProduction ? "__Host-indexator_session" : "indexator_session";

const baseCookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: isProduction,
  path: "/",
} as const;

export async function readSessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Options of the session cookie; also for setting it on a `NextResponse` directly. */
export function sessionCookieOptions(expiresAt: Date) {
  return {
    ...baseCookie,
    expires: expiresAt,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  };
}

/** Sets the session cookie. Only possible in Server Actions and Route Handlers. */
export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
}

/**
 * The theme cookie for a user's saved preference, so a new device shows their theme from the first
 * page after sign-in. Readable by the pre-paint script, hence not httpOnly.
 */
export function themeCookie(storedPreferences: unknown) {
  return {
    name: THEME_COOKIE,
    value: resolvePreferences(storedPreferences).theme,
    options: { path: "/", sameSite: "lax", maxAge: THEME_COOKIE_MAX_AGE },
  } as const;
}

export async function setThemeCookie(storedPreferences: unknown): Promise<void> {
  const { name, value, options } = themeCookie(storedPreferences);
  (await cookies()).set(name, value, options);
}

export async function deleteSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", { ...baseCookie, maxAge: 0 });
}

/**
 * Cookie writes throw while a Server Component renders. Session refreshes are opportunistic
 * (the database expiry is what counts), so those calls go through this wrapper.
 */
export async function tryCookieWrite(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch {
    // Rendering a Server Component: the cookie is re-issued on the next action or route handler.
  }
}

/** The client IP as reported by the platform proxy (first `x-forwarded-for` hop). */
export async function getClientIp(): Promise<string> {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || list.get("x-real-ip")?.trim() || "unknown";
}

export async function getUserAgent(): Promise<string | null> {
  return (await headers()).get("user-agent");
}

/** Short-lived cookies for the OAuth round trip (state, PKCE verifier, return path). */
export const OAUTH_COOKIE = {
  state: "indexator_oauth_state",
  verifier: "indexator_oauth_verifier",
  next: "indexator_oauth_next",
} as const;

export const OAUTH_COOKIE_OPTIONS = {
  ...baseCookie,
  path: "/api/auth",
  maxAge: 10 * 60,
} as const;
