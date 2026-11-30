import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { deleteSessionCookie, readSessionToken, setSessionCookie, tryCookieWrite } from "./cookies";
import { signInPath } from "./redirect";
import { validateSessionToken, type SessionRecord } from "./sessions";
import type { SessionUser } from "./types";
import { toSessionUser } from "./users";

interface CurrentSession {
  session: SessionRecord;
  user: SessionUser;
}

/**
 * The session behind this request's cookie, memoised per request. Also used by server actions
 * that need the session id (e.g. "sign out other devices").
 */
export const getCurrentSession = cache(async (): Promise<CurrentSession | null> => {
  const token = await readSessionToken();
  if (!token) return null;
  // Session validation compares against the current time, which is only allowed at request time.
  await connection();
  const result = await validateSessionToken(token);
  if (!result) {
    await tryCookieWrite(deleteSessionCookie);
    return null;
  }
  if (result.refreshed) {
    await tryCookieWrite(() => setSessionCookie(token, result.session.expiresAt));
  }
  return { session: result.session, user: toSessionUser(result.user) };
});

/**
 * The signed-in user, or `null`. Reads the session cookie, so callers must render inside a
 * `<Suspense>` boundary. Memoised per request with React `cache()`.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  return (await getCurrentSession())?.user ?? null;
}

/**
 * The signed-in user; otherwise redirects to `/sign-in?next=<next>`. `next` is sanitised to a
 * same-origin relative path, so it can never become an open redirect.
 */
export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(signInPath(next));
  return user;
}

/** The minimal identity that services take for access control: `{ id }` or `null`. */
export async function getViewer(): Promise<{ id: string } | null> {
  const user = await getCurrentUser();
  return user ? { id: user.id } : null;
}
