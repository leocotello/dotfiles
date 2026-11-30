import { NextResponse, type NextRequest } from "next/server";

import { OAUTH_COOKIE, OAUTH_COOKIE_OPTIONS } from "@/lib/auth/cookies";
import { createAuthorizationRequest, isOAuthProviderEnabled } from "@/lib/auth/oauth";
import { safeRedirectPath } from "@/lib/auth/redirect";

/** Starts social sign-in: stores state (+ PKCE verifier) in short-lived cookies and redirects. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
): Promise<Response> {
  const { provider } = await context.params;
  if (!isOAuthProviderEnabled(provider)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const authorization = createAuthorizationRequest(provider);
  if (!authorization) return new NextResponse("Not found", { status: 404 });

  const next = safeRedirectPath(request.nextUrl.searchParams.get("next"), "/");
  const response = NextResponse.redirect(authorization.url);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(OAUTH_COOKIE.state, authorization.state, OAUTH_COOKIE_OPTIONS);
  response.cookies.set(OAUTH_COOKIE.next, next, OAUTH_COOKIE_OPTIONS);
  if (authorization.codeVerifier) {
    response.cookies.set(OAUTH_COOKIE.verifier, authorization.codeVerifier, OAUTH_COOKIE_OPTIONS);
  } else {
    response.cookies.set(OAUTH_COOKIE.verifier, "", { ...OAUTH_COOKIE_OPTIONS, maxAge: 0 });
  }
  return response;
}
