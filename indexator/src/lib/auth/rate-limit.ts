/**
 * Fixed-window rate limiter backed by the `rate_limits` table, so limits hold across server
 * processes. One atomic upsert per check: the window restarts when it has elapsed, otherwise the
 * counter is incremented. The upsert takes the process-wide write lock itself (a hit that landed
 * in the middle of another request's write transaction would otherwise stall the server), so
 * callers never wrap it.
 *
 *   const limit = await rateLimit(`comment:${viewer.id}`, { limit: 10, windowSeconds: 60 });
 *   if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };
 */

import "server-only";

import { eq, lt, sql } from "drizzle-orm";

import { db, rateLimits } from "@/lib/db";
import { withWriteLock } from "@/lib/db/write-lock";

import { sha256Hex } from "./tokens";

export interface RateLimitOptions {
  /** Allowed hits per window. */
  limit: number;
  windowSeconds: number;
  /** Clock override for tests. */
  now?: Date;
}

export interface RateLimitResult {
  /** False once this hit exceeds the limit. */
  ok: boolean;
  /** Hits left in the current window after this one. */
  remaining: number;
  /** When the current window ends. */
  resetAt: Date;
  /** Seconds until the window ends (for a Retry-After header or a message). */
  retryAfterSeconds: number;
}

/** Records one hit for `key` and reports whether it is within the limit. */
export async function rateLimit(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const windowMs = Math.max(1, Math.round(options.windowSeconds * 1000));
  const expiredBefore = nowMs - windowMs;

  const [row] = await withWriteLock(() =>
    db
      .insert(rateLimits)
      .values({ key, windowStart: now, count: 1 })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`case when ${rateLimits.windowStart} <= ${expiredBefore} then 1 else ${rateLimits.count} + 1 end`,
          windowStart: sql`case when ${rateLimits.windowStart} <= ${expiredBefore} then ${nowMs} else ${rateLimits.windowStart} end`,
        },
      })
      .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart }),
  );

  const resetAt = new Date(row.windowStart.getTime() + windowMs);
  return {
    ok: row.count <= options.limit,
    remaining: Math.max(0, options.limit - row.count),
    resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - nowMs) / 1000)),
  };
}

/** Forgets a key (e.g. clear failed sign-in attempts after a successful sign-in). */
export async function resetRateLimit(key: string): Promise<void> {
  await withWriteLock(() => db.delete(rateLimits).where(eq(rateLimits.key, key)));
}

/** Housekeeping: drops counters whose window started before `before`. */
export async function pruneRateLimits(before: Date): Promise<number> {
  const result = await withWriteLock(() =>
    db.delete(rateLimits).where(lt(rateLimits.windowStart, before)),
  );
  return result.rowsAffected;
}

/**
 * A rate-limit key for personal data (an e-mail address): hashed, so the table never holds it in
 * clear text.
 */
export function hashedKey(prefix: string, value: string): string {
  return `${prefix}:${sha256Hex(value.trim().toLowerCase()).slice(0, 32)}`;
}

/** A user-facing message for a refused request. */
export function rateLimitMessage(result: Pick<RateLimitResult, "retryAfterSeconds">): string {
  const minutes = Math.ceil(result.retryAfterSeconds / 60);
  return minutes <= 1
    ? "Too many attempts. Please wait a minute and try again."
    : `Too many attempts. Please try again in ${minutes} minutes.`;
}
