import { timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import {
  OAUTH_COOKIE,
  OAUTH_COOKIE_OPTIONS,
  SESSION_COOKIE,
  sessionCookieOptions,
  themeCookie,
} from "@/lib/auth/cookies";
import {
  fetchOAuthProfile,
  isOAuthProviderEnabled,
  signInWithOAuthProfile,
} from "@/lib/auth/oauth";
import { onboardingPath, safeRedirectPath } from "@/lib/auth/redirect";
import { createSession } from "@/lib/auth/sessions";
import { absoluteUrl } from "@/lib/config/env";

type OAuthError = "oauth_cancelled" | "oauth_failed" | "oauth_email" | "oauth_conflict";

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function finish(path: string): NextResponse {
  const response = NextResponse.redirect(absoluteUrl(path));
  response.headers.set("Cache-Control", "no-store");
  for (const name of Object.values(OAUTH_COOKIE)) {
    response.cookies.set(name, "", { ...OAUTH_COOKIE_OPTIONS, maxAge: 0 });
  }
  return response;
}

function fail(error: OAuthError, next: string): NextResponse {
  const params = new URLSearchParams({ error });
  if (next !== "/") params.set("next", next);
  return finish(`/sign-in?${params.toString()}`);
}

/**
 * Completes social sign-in: validates state, exchanges the code, links or creates the account,
 * starts a session and redirects to the saved `next` path (new accounts go through onboarding).
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
): Promise<Response> {
  const { provider } = await context.params;
  if (!isOAuthProviderEnabled(provider)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const next = safeRedirectPath(request.cookies.get(OAUTH_COOKIE.next)?.value, "/");
  if (params.get("error")) return fail("oauth_cancelled", next);

  const code = params.get("code");
  const state = params.get("state");
  const storedState = request.cookies.get(OAUTH_COOKIE.state)?.value;
  const verifier = request.cookies.get(OAUTH_COOKIE.verifier)?.value || null;
  if (!code || !state || !storedState || !sameSecret(state, storedState)) {
    return fail("oauth_failed", next);
  }

  let result: Awaited<ReturnType<typeof signInWithOAuthProfile>>;
  try {
    const profile = await fetchOAuthProfile(provider, code, verifier);
    result = await signInWithOAuthProfile(profile);
  } catch (error) {
    console.error(`[auth] ${provider} sign-in failed:`, error);
    return fail("oauth_failed", next);
  }
  if (!result.ok) {
    return fail(result.reason === "email_unverified" ? "oauth_email" : "oauth_conflict", next);
  }

  const { token, session } = await createSession(result.user.id, {
    userAgent: request.headers.get("user-agent"),
  });
  const response = finish(
    result.isNewUser || !result.user.onboardedAt ? onboardingPath(next) : next,
  );
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(session.expiresAt));
  const theme = themeCookie(result.user.preferences);
  response.cookies.set(theme.name, theme.value, theme.options);
  return response;
}
