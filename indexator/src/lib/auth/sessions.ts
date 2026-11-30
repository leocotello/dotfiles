/**
 * Database sessions. The cookie carries a random 256-bit token; only its SHA-256 digest is stored
 * (`sessions.id`), so a leaked database cannot be replayed as cookies. Sessions last 30 days and
 * slide: a session used after its half-life is extended to a fresh 30 days.
 *
 * Pure service code (no Next.js APIs): the cookie layer lives in `./cookies.ts`.
 */

import "server-only";

import { and, eq, lte, ne } from "drizzle-orm";

import { db, sessions, users, type DbExecutor, type User } from "@/lib/db";
import { withWriteLock } from "@/lib/db/write-lock";

import { generateSecretToken, isWellFormedToken, sha256Hex } from "./tokens";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Lifetime of a session (and of its cookie). */
export const SESSION_DURATION_MS = 30 * DAY_MS;

/** A session with less than this left is extended on use. */
export const SESSION_REFRESH_THRESHOLD_MS = SESSION_DURATION_MS / 2;

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface CreatedSession {
  /** The raw token for the cookie. Never store it. */
  token: string;
  session: SessionRecord;
}

/** Creates a session for a user and returns the token to put in the cookie. */
export async function createSession(
  userId: string,
  options: { userAgent?: string | null; now?: Date; executor?: DbExecutor } = {},
): Promise<CreatedSession> {
  const now = options.now ?? new Date();
  const token = generateSecretToken();
  const session: SessionRecord = {
    id: sha256Hex(token),
    userId,
    expiresAt: new Date(now.getTime() + SESSION_DURATION_MS),
  };
  await withWriteLock(() =>
    (options.executor ?? db).insert(sessions).values({
      ...session,
      createdAt: now,
      userAgent: options.userAgent ? options.userAgent.slice(0, 512) : null,
    }),
  );
  return { token, session };
}

export interface ValidatedSession {
  session: SessionRecord;
  user: User;
  /** True when the expiry was just extended, i.e. the cookie should be re-issued. */
  refreshed: boolean;
}

/**
 * Resolves a cookie token to its session and user. Expired sessions are deleted and return
 * `null`; sessions past their half-life are extended.
 */
export async function validateSessionToken(
  token: string,
  now: Date = new Date(),
): Promise<ValidatedSession | null> {
  if (!isWellFormedToken(token)) return null;
  const id = sha256Hex(token);
  const rows = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const session: SessionRecord = {
    id: row.session.id,
    userId: row.session.userId,
    expiresAt: row.session.expiresAt,
  };
  if (session.expiresAt.getTime() <= now.getTime()) {
    await withWriteLock(() => db.delete(sessions).where(eq(sessions.id, id)));
    return null;
  }

  let refreshed = false;
  if (session.expiresAt.getTime() - now.getTime() < SESSION_REFRESH_THRESHOLD_MS) {
    session.expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
    const { expiresAt } = session;
    await withWriteLock(() => db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id)));
    refreshed = true;
  }
  return { session, user: row.user, refreshed };
}

/** Ends one session (sign-out). */
export async function invalidateSession(sessionId: string): Promise<void> {
  await withWriteLock(() => db.delete(sessions).where(eq(sessions.id, sessionId)));
}

/** The session id behind a cookie token. */
export function sessionIdFromToken(token: string): string {
  return sha256Hex(token);
}

/**
 * Ends every session of a user ("sign out everywhere"), optionally keeping the current one.
 * Returns the number of sessions removed.
 */
export async function invalidateUserSessions(
  userId: string,
  options: { exceptSessionId?: string; executor?: DbExecutor } = {},
): Promise<number> {
  const where = options.exceptSessionId
    ? and(eq(sessions.userId, userId), ne(sessions.id, options.exceptSessionId))
    : eq(sessions.userId, userId);
  const result = await withWriteLock(() => (options.executor ?? db).delete(sessions).where(where));
  return result.rowsAffected;
}

/** Housekeeping: removes sessions that have expired. Returns the number removed. */
export async function deleteExpiredSessions(now: Date = new Date()): Promise<number> {
  const result = await withWriteLock(() => db.delete(sessions).where(lte(sessions.expiresAt, now)));
  return result.rowsAffected;
}
