/**
 * Follows, saves and likes of indices, and follows between users.
 *
 * Every toggle is idempotent: the caller says which state it wants (`active` / `following`), and
 * the result is the state afterwards plus the new count, whatever the state was before. Only an
 * index the actor can see can be followed, saved or liked; anything else is "not found".
 */

import "server-only";

import { and, count, eq, isNull } from "drizzle-orm";

import {
  comments,
  db,
  indexFollows,
  indexLikes,
  indexSaves,
  userFollows,
  users,
  type DbExecutor,
} from "@/lib/db";
import { requestTime } from "@/lib/indices/request-time";
import { writeTransaction } from "@/lib/indices/write-lock";

import { failure, INDEX_NOT_FOUND, invalidInput, visibleIndex } from "./internal";
import { dedupeKeys, notify } from "./notify";
import { indexReactionSchema, userFollowSchema } from "./schemas";
import type {
  IndexEngagementCounts,
  IndexReactionKind,
  IndexReactionState,
  MutationResult,
  UserFollowState,
  Viewer,
} from "./types";

const REACTION_TABLES = {
  follow: indexFollows,
  save: indexSaves,
  like: indexLikes,
} as const;

type ReactionTable = (typeof REACTION_TABLES)[IndexReactionKind];

async function countReactions(
  executor: DbExecutor,
  table: ReactionTable,
  indexId: string,
): Promise<number> {
  const [row] = await executor
    .select({ value: count() })
    .from(table)
    .where(eq(table.indexId, indexId));
  return row?.value ?? 0;
}

async function countFollowers(executor: DbExecutor, userId: string): Promise<number> {
  const [row] = await executor
    .select({ value: count() })
    .from(userFollows)
    .where(eq(userFollows.followingId, userId));
  return row?.value ?? 0;
}

/**
 * Sets the actor's follow / save / like of an index to `active`. Following and liking notify the
 * index's creator once (`index_followed` / `index_liked`); saving is private and notifies nobody.
 * Undoing works even when the index is no longer visible (the reaction is removed), but the result
 * is then "not found".
 */
export async function setIndexReaction(
  userId: string,
  kind: IndexReactionKind,
  input: unknown,
): Promise<MutationResult<IndexReactionState>> {
  const parsed = indexReactionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { indexId, active } = parsed.data;
  const table = REACTION_TABLES[kind];

  const result = await writeTransaction(async (tx) => {
    const index = await visibleIndex(tx, indexId, { id: userId });
    if (!index) {
      if (!active) {
        await tx.delete(table).where(and(eq(table.userId, userId), eq(table.indexId, indexId)));
      }
      return null;
    }
    if (active) {
      const inserted = await tx
        .insert(table)
        .values({ userId, indexId })
        .onConflictDoNothing()
        .returning({ userId: table.userId });
      if (inserted.length > 0 && kind !== "save") {
        await notify(tx, index.ownerId, {
          type: kind === "follow" ? "index_followed" : "index_liked",
          actorId: userId,
          indexId,
          dedupeKey:
            kind === "follow"
              ? dedupeKeys.indexFollowed(userId, indexId)
              : dedupeKeys.indexLiked(userId, indexId),
        });
      }
    } else {
      await tx.delete(table).where(and(eq(table.userId, userId), eq(table.indexId, indexId)));
    }
    return countReactions(tx, table, indexId);
  });

  if (result === null) return INDEX_NOT_FOUND;
  return { ok: true, indexId, kind, active, count: result };
}

/** `setIndexReaction(userId, "follow", { indexId, active })`. */
export function setIndexFollow(userId: string, input: unknown) {
  return setIndexReaction(userId, "follow", input);
}

/** `setIndexReaction(userId, "save", { indexId, active })`. */
export function setIndexSave(userId: string, input: unknown) {
  return setIndexReaction(userId, "save", input);
}

/** `setIndexReaction(userId, "like", { indexId, active })`. */
export function setIndexLike(userId: string, input: unknown) {
  return setIndexReaction(userId, "like", input);
}

/**
 * Sets whether the actor follows another user. Following yourself is refused; following notifies
 * the other user once (`new_follower`). Private profiles can be followed (they hide their lists,
 * not their existence).
 */
export async function setUserFollow(
  userId: string,
  input: unknown,
): Promise<MutationResult<UserFollowState>> {
  const parsed = userFollowSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { userId: targetId, following } = parsed.data;
  if (targetId === userId) {
    return failure("invalid", "You cannot follow yourself.", {
      userId: ["You cannot follow yourself."],
    });
  }

  const result = await writeTransaction(async (tx) => {
    const [target] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    if (!target) return null;
    if (following) {
      const inserted = await tx
        .insert(userFollows)
        .values({ followerId: userId, followingId: targetId })
        .onConflictDoNothing()
        .returning({ followerId: userFollows.followerId });
      if (inserted.length > 0) {
        await notify(tx, targetId, {
          type: "new_follower",
          actorId: userId,
          dedupeKey: dedupeKeys.newFollower(userId),
        });
      }
    } else {
      await tx
        .delete(userFollows)
        .where(and(eq(userFollows.followerId, userId), eq(userFollows.followingId, targetId)));
    }
    return countFollowers(tx, targetId);
  });

  if (result === null) return failure("not_found", "This profile does not exist.");
  return { ok: true, userId: targetId, following, followersCount: result };
}

/** Follower, like, save and (not deleted) comment counts of an index, or `null` when not visible. */
export async function getIndexEngagementCounts(
  indexId: string,
  viewer: Viewer,
): Promise<IndexEngagementCounts | null> {
  await requestTime();
  const index = await visibleIndex(db, indexId, viewer);
  if (!index) return null;
  const [followers, likes, saves, [commentRow]] = await Promise.all([
    countReactions(db, indexFollows, indexId),
    countReactions(db, indexLikes, indexId),
    countReactions(db, indexSaves, indexId),
    db
      .select({ value: count() })
      .from(comments)
      .where(and(eq(comments.indexId, indexId), isNull(comments.deletedAt))),
  ]);
  return { followers, likes, saves, comments: commentRow?.value ?? 0 };
}

/** Whether `viewer` follows `userId` (`false` for guests and for yourself). */
export async function isFollowingUser(viewer: Viewer, userId: string): Promise<boolean> {
  if (!viewer || viewer.id === userId) return false;
  await requestTime();
  const [row] = await db
    .select({ id: userFollows.followerId })
    .from(userFollows)
    .where(and(eq(userFollows.followerId, viewer.id), eq(userFollows.followingId, userId)))
    .limit(1);
  return Boolean(row);
}

/** Followers and followings of a user (no privacy check: profile code decides what to show). */
export async function getUserFollowCounts(
  userId: string,
): Promise<{ followers: number; following: number }> {
  await requestTime();
  const [followers, [followingRow]] = await Promise.all([
    countFollowers(db, userId),
    db.select({ value: count() }).from(userFollows).where(eq(userFollows.followerId, userId)),
  ]);
  return { followers, following: followingRow?.value ?? 0 };
}
