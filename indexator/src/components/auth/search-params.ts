import { safeRedirectPath } from "@/lib/auth/redirect";

export type SearchParams = Record<string, string | string[] | undefined>;

/** The first value of a search parameter. */
export function firstParam(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

/** The sanitised `?next=` path ("/" when missing or unsafe). */
export function nextParam(params: SearchParams): string {
  return safeRedirectPath(firstParam(params, "next"), "/");
}

/** `path` carrying `next` along when it is not the home page. */
export function withNext(path: string, next: string): string {
  return next === "/" ? path : `${path}?next=${encodeURIComponent(next)}`;
}

const SIGN_IN_NOTICES: Record<string, { tone: "error" | "info"; message: string }> = {
  oauth_cancelled: {
    tone: "info",
    message: "Social sign-in was cancelled. You can try again or use your email.",
  },
  oauth_failed: {
    tone: "error",
    message: "We could not complete social sign-in. Please try again, or sign in with your email.",
  },
  oauth_email: {
    tone: "error",
    message:
      "Your social account did not share a verified email address, so we could not sign you in with it.",
  },
  oauth_conflict: {
    tone: "error",
    message:
      "That social account is linked to a different Indexator account. Sign in with your email instead.",
  },
};

/** The message for `?error=` on the sign-in page (set by the OAuth callback), if any. */
export function signInNotice(params: SearchParams) {
  const code = firstParam(params, "error");
  return code ? (SIGN_IN_NOTICES[code] ?? null) : null;
}
