import { NextResponse } from "next/server";

import { PASSWORD_RESET_COOKIE, PASSWORD_RESET_COOKIE_OPTIONS } from "@/lib/auth/cookies";
import { isPasswordResetTokenValid } from "@/lib/auth/password-reset";

/**
 * GET /reset-password/<token> — where the mailed link lands.
 *
 * The token must never be part of a rendered page's address: pages are prerendered into shells
 * that are shared between visitors, and an address also ends up in history and referrers. So this
 * handler (never cached, never prerendered) moves a valid token into a short-lived httpOnly
 * cookie and sends the browser on to the parameter-less form at `/reset-password`. An invalid or
 * used token clears the cookie, and the same page then explains that the link no longer works.
 * Opening the link does not use the token up (mail scanners follow links too).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await context.params;
  const valid = await isPasswordResetTokenValid(token);

  // A relative Location keeps the redirect on whatever public origin the browser used.
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      Location: "/reset-password",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
  response.cookies.set(
    PASSWORD_RESET_COOKIE,
    valid ? token : "",
    valid ? PASSWORD_RESET_COOKIE_OPTIONS : { ...PASSWORD_RESET_COOKIE_OPTIONS, maxAge: 0 },
  );
  return response;
}
