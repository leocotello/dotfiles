/**
 * Public profiles (`/u/<username>`) and their lists.
 *
 * A private profile (`users.isPrivate`) seen by anyone but its owner shows only a minimal header:
 * name, avatar and the follow button. Its counts, bio, followers, following and followed indices
 * are hidden (`null`). The owner always sees everything.
 */

import "server-only";

import { and, count, desc, eq, lt, or, sql } from "drizzle-orm";

import { db, indices, userFollows, users } from "@/lib/db";
import {
  getFollowedIndices,
  getProfileFollowedIndices,
  publiclyVisible,
  type CardListOptions,
  type IndexCardPage,
} from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";

import { getUserFollowCounts, isFollowingUser } from "./engagement";
import { decodeCursor, encodeCursor, pageSize, toUserSummary, userSummaryColumns } from "./internal";
import type { Profile, ProfileListUser, ProfileUserPage, Viewer } from "./types";

async function findProfileUser(username: string) {
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(normalized)) return null;
  const [row] = await db
    .select({
      ...userSummaryColumns,
      bio: users.bio,
      isPrivate: users.isPrivate,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.username, normalized))
    .limit(1);
  return row ?? null;
}

/** `true` when `viewer` may see the lists of `userId`. */
async function listsVisible(userId: string, viewer: Viewer): Promise<boolean> {
  if (viewer?.id === userId) return true;
  const [row] = await db
    .select({ isPrivate: users.isPrivate })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row !== undefined && !row.isPrivate;
}

/** A profile by username as `viewer` may see it, or `null` when no such user exists. */
export async function getProfile(username: string, viewer: Viewer): Promise<Profile | null> {
  await requestTime();
  const user = await findProfileUser(username);
  if (!user) return null;
  const isSelf = viewer?.id === user.id;
  const isRestricted = user.isPrivate && !isSelf;
  const [isFollowing, counts] = await Promise.all([
    isFollowingUser(viewer, user.id),
    isRestricted
      ? Promise.resolve(null)
      : Promise.all([
          getUserFollowCounts(user.id),
          db
            .select({ value: count() })
            .from(indices)
            .where(and(eq(indices.ownerId, user.id), publiclyVisible())),
        ]).then(([follows, [indexRow]]) => ({
          followers: follows.followers,
          following: follows.following,
          publicIndices: indexRow?.value ?? 0,
        })),
  ]);
  return {
    user: {
      ...toUserSummary(user),
      bio: isRestricted || !user.bio ? null : user.bio,
      isPrivate: user.isPrivate,
      joinedAt: isRestricted ? null : user.createdAt,
    },
    isSelf,
    isFollowing,
    isRestricted,
    counts,
  };
}

async function followList(
  userId: string,
  viewer: Viewer,
  direction: "followers" | "following",
  options: { cursor?: string | null; limit?: number },
): Promise<ProfileUserPage | null> {
  await requestTime();
  if (!(await listsVisible(userId, viewer))) return null;
  const limit = pageSize(options.limit);
  const after = decodeCursor(options.cursor);
  const self = direction === "followers" ? userFollows.followingId : userFollows.followerId;
  const other = direction === "followers" ? userFollows.followerId : userFollows.followingId;
  const beforeCursor = after
    ? or(
        lt(userFollows.createdAt, new Date(after.time)),
        and(eq(userFollows.createdAt, new Date(after.time)), lt(other, after.id)),
      )
    : undefined;
  const viewerFollows = viewer
    ? sql<number>`exists (select 1 from ${userFollows} as vf where vf.follower_id = ${viewer.id} and vf.following_id = ${users.id})`
    : sql<number>`0`;

  const rows = await db
    .select({
      ...userSummaryColumns,
      bio: users.bio,
      isPrivate: users.isPrivate,
      followedAt: userFollows.createdAt,
      viewerFollows,
    })
    .from(userFollows)
    .innerJoin(users, eq(users.id, other))
    .where(and(eq(self, userId), beforeCursor))
    .orderBy(desc(userFollows.createdAt), desc(other))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const items = page.map(
    (row): ProfileListUser => ({
      ...toUserSummary(row),
      bio: row.isPrivate || !row.bio ? null : row.bio,
      isPrivate: row.isPrivate,
      isSelf: viewer?.id === row.id,
      isFollowing: Number(row.viewerFollows) === 1,
    }),
  );
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.followedAt.getTime(), last.id) : null,
  };
}

/** People following `userId`, most recent first; `null` when the profile is private to `viewer`. */
export function listFollowers(
  userId: string,
  viewer: Viewer,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<ProfileUserPage | null> {
  return followList(userId, viewer, "followers", options);
}

/** People `userId` follows, most recent first; `null` when the profile is private to `viewer`. */
export function listFollowing(
  userId: string,
  viewer: Viewer,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<ProfileUserPage | null> {
  return followList(userId, viewer, "following", options);
}

/**
 * The indices `userId` follows, for their profile: everything they can see for the owner, only
 * public published indices for anyone else; `null` when the profile is private to `viewer`.
 */
export async function listProfileFollowedIndices(
  userId: string,
  viewer: Viewer,
  options: CardListOptions = {},
): Promise<IndexCardPage | null> {
  await requestTime();
  if (viewer?.id === userId) return getFollowedIndices(userId, options);
  if (!(await listsVisible(userId, viewer))) return null;
  const page = await getProfileFollowedIndices(userId, viewer, options);
  return {
    ...page,
    items: page.items.filter((card) => card.visibility === "public" && card.status === "published"),
  };
}
