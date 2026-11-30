/**
 * Helpers shared by the social services. Not part of the public API.
 */

import "server-only";

import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { indices, users, type DbExecutor, type Index } from "@/lib/db";
import { rateLimit, rateLimitMessage, type RateLimitOptions } from "@/lib/auth";
import { visibleToViewer } from "@/lib/indices";
import { fieldErrorsFrom } from "@/lib/indices/schemas";
import { withWriteLock } from "@/lib/indices/write-lock";

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./schemas";
import type { MutationResult, UserSummary, Viewer } from "./types";

export type Failure = Extract<MutationResult, { ok: false }>;

export function failure(code: Failure["code"], error: string, fieldErrors?: Failure["fieldErrors"]): Failure {
  return fieldErrors ? { ok: false, code, error, fieldErrors } : { ok: false, code, error };
}

export function invalidInput(error: z.ZodError): Failure {
  return failure("invalid", "Please check the highlighted fields.", fieldErrorsFrom(error));
}

export const INDEX_NOT_FOUND: Failure = failure("not_found", "This index does not exist.");

/** The columns of `users` that make a `UserSummary`. */
export const userSummaryColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarColor: users.avatarColor,
  avatarUrl: users.avatarUrl,
  isEditorial: users.isEditorial,
  isSample: users.isSample,
};

export function toUserSummary(row: UserSummary): UserSummary {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl,
    isEditorial: row.isEditorial,
    isSample: row.isSample,
  };
}

/** The index when `viewer` may see it — read on `executor`, so it can run inside a transaction. */
export async function visibleIndex(
  executor: DbExecutor,
  indexId: string,
  viewer: Viewer,
): Promise<Index | null> {
  const [row] = await executor
    .select()
    .from(indices)
    .where(and(eq(indices.id, indexId), visibleToViewer(viewer)))
    .limit(1);
  return row ?? null;
}

/**
 * A rate-limit hit, serialised with the module's other writes (the local driver cannot overlap a
 * write with an open transaction of the same process). `null` when within the limit.
 */
export async function limitOrFailure(
  key: string,
  options: RateLimitOptions,
): Promise<Failure | null> {
  const check = await withWriteLock(() => rateLimit(key, options));
  return check.ok ? null : failure("rate_limited", rateLimitMessage(check));
}

export function pageSize(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit)));
}

/** Opaque keyset cursor: the sort time and id of the last row of a page. */
export function encodeCursor(time: number, id: string): string {
  return Buffer.from(`${time}:${id}`, "utf8").toString("base64url");
}

export function decodeCursor(cursor: string | null | undefined): { time: number; id: string } | null {
  if (!cursor) return null;
  const decoded = Buffer.from(cursor, "base64url").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator <= 0) return null;
  const time = Number(decoded.slice(0, separator));
  const id = decoded.slice(separator + 1);
  return Number.isSafeInteger(time) && id ? { time, id } : null;
}

/** Opaque offset cursor, for rankings that have no stable key. */
export function encodeOffset(offset: number): string {
  return Buffer.from(`o${offset}`, "utf8").toString("base64url");
}

export function decodeOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const decoded = Buffer.from(cursor, "base64url").toString("utf8");
  const offset = decoded.startsWith("o") ? Number(decoded.slice(1)) : NaN;
  return Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
}

/** First `max` characters of a text on one line, with an ellipsis when cut. */
export function excerpt(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}
