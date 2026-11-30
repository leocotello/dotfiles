/**
 * Reading and acknowledging notifications. They are created by `./notify` inside the transaction
 * of their event (follow, like, comment, reply, fork, publish, feature).
 *
 * A notification about an index the recipient can no longer see (it went private) is not listed
 * and not counted.
 */

import "server-only";

import { and, count, desc, eq, isNull, lt, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import { comments, db, indices, notifications, users } from "@/lib/db";
import { visibleToViewer } from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";
import { withWriteLock } from "@/lib/indices/write-lock";

import {
  decodeCursor,
  encodeCursor,
  excerpt,
  failure,
  invalidInput,
  pageSize,
  toUserSummary,
} from "./internal";
import { notificationIdSchema } from "./schemas";
import type {
  MutationResult,
  NotificationIndexSummary,
  NotificationItem,
  NotificationPage,
  UserSummary,
} from "./types";

const actor = alias(users, "actor");

function stillVisible(userId: string): SQL {
  return or(isNull(notifications.indexId), visibleToViewer({ id: userId }, indices)) as SQL;
}

function describe(
  type: NotificationItem["type"],
  who: UserSummary | null,
  index: NotificationIndexSummary | null,
  commentId: string | null,
  data: Record<string, unknown> | null,
): { message: string; href: string } | null {
  const name = who?.displayName ?? "Someone";
  const indexHref = index ? `/i/${index.slug}` : null;
  const commentHref = indexHref && commentId ? `${indexHref}#comment-${commentId}` : indexHref;
  switch (type) {
    case "new_follower":
      return who ? { message: `${name} started following you`, href: `/u/${who.username}` } : null;
    case "index_followed":
      return index && indexHref
        ? { message: `${name} followed your index ${index.name}`, href: indexHref }
        : null;
    case "index_liked":
      return index && indexHref
        ? { message: `${name} liked your index ${index.name}`, href: indexHref }
        : null;
    case "index_commented":
      return index && commentHref
        ? { message: `${name} commented on ${index.name}`, href: commentHref }
        : null;
    case "comment_replied":
      return index && commentHref
        ? { message: `${name} replied to your comment on ${index.name}`, href: commentHref }
        : null;
    case "index_forked":
      return index && indexHref
        ? { message: `${name} created their own version of ${index.name}`, href: indexHref }
        : null;
    case "index_featured": {
      if (!index || !indexHref) return null;
      const date = typeof data?.date === "string" ? ` for ${data.date}` : "";
      return { message: `${index.name} is the Index of the Day${date}`, href: indexHref };
    }
    case "followed_creator_published":
      return index && indexHref
        ? { message: `${name} published a new index: ${index.name}`, href: indexHref }
        : null;
  }
}

/** The user's notifications, newest first. */
export async function listNotifications(
  userId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<NotificationPage> {
  await requestTime();
  const limit = pageSize(options.limit);
  const before = decodeCursor(options.cursor);
  const beforeCursor = before
    ? or(
        lt(notifications.createdAt, new Date(before.time)),
        and(eq(notifications.createdAt, new Date(before.time)), lt(notifications.id, before.id)),
      )
    : undefined;

  const rows = await db
    .select({
      notification: notifications,
      actorId: actor.id,
      actorUsername: actor.username,
      actorDisplayName: actor.displayName,
      actorAvatarColor: actor.avatarColor,
      actorAvatarUrl: actor.avatarUrl,
      actorIsEditorial: actor.isEditorial,
      actorIsSample: actor.isSample,
      indexId: indices.id,
      indexSlug: indices.slug,
      indexName: indices.name,
      indexIcon: indices.icon,
      indexColor: indices.color,
      commentBody: comments.body,
      commentDeletedAt: comments.deletedAt,
    })
    .from(notifications)
    .leftJoin(actor, eq(actor.id, notifications.actorId))
    .leftJoin(indices, eq(indices.id, notifications.indexId))
    .leftJoin(comments, eq(comments.id, notifications.commentId))
    .where(and(eq(notifications.userId, userId), stillVisible(userId), beforeCursor))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const items = page.flatMap((row): NotificationItem[] => {
    const n = row.notification;
    const who =
      row.actorId !== null &&
      row.actorUsername !== null &&
      row.actorDisplayName !== null &&
      row.actorAvatarColor !== null &&
      row.actorIsEditorial !== null &&
      row.actorIsSample !== null
        ? toUserSummary({
            id: row.actorId,
            username: row.actorUsername,
            displayName: row.actorDisplayName,
            avatarColor: row.actorAvatarColor,
            avatarUrl: row.actorAvatarUrl,
            isEditorial: row.actorIsEditorial,
            isSample: row.actorIsSample,
          })
        : null;
    const index: NotificationIndexSummary | null =
      row.indexId !== null &&
      row.indexSlug !== null &&
      row.indexName !== null &&
      row.indexIcon !== null &&
      row.indexColor !== null
        ? {
            id: row.indexId,
            slug: row.indexSlug,
            name: row.indexName,
            icon: row.indexIcon,
            color: row.indexColor,
          }
        : null;
    const comment =
      n.commentId && row.commentBody !== null && row.commentDeletedAt === null
        ? { id: n.commentId, excerpt: excerpt(row.commentBody) }
        : null;
    const text = describe(n.type, who, index, comment?.id ?? null, n.data);
    if (!text) return [];
    return [
      {
        id: n.id,
        type: n.type,
        createdAt: n.createdAt,
        readAt: n.readAt,
        isRead: n.readAt !== null,
        actor: who,
        index,
        comment,
        ...text,
      },
    ];
  });
  const last = page[page.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor(last.notification.createdAt.getTime(), last.notification.id)
        : null,
  };
}

/** Unread notifications of the user (for the bell badge). */
export async function getUnreadNotificationCount(userId: string): Promise<number> {
  await requestTime();
  const [row] = await db
    .select({ value: count() })
    .from(notifications)
    .leftJoin(indices, eq(indices.id, notifications.indexId))
    .where(
      and(eq(notifications.userId, userId), isNull(notifications.readAt), stillVisible(userId)),
    );
  return row?.value ?? 0;
}

/** Marks one of the user's notifications as read. Idempotent. */
export async function markNotificationRead(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; unreadCount: number }>> {
  const parsed = notificationIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id } = parsed.data;
  const found = await withWriteLock(async () => {
    const [row] = await db
      .select({ readAt: notifications.readAt })
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .limit(1);
    if (!row) return false;
    if (row.readAt === null) {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
    }
    return true;
  });
  if (!found) return failure("not_found", "This notification does not exist.");
  return { ok: true, id, unreadCount: await getUnreadNotificationCount(userId) };
}

/** Marks every notification of the user as read. */
export async function markAllNotificationsRead(
  userId: string,
): Promise<MutationResult<{ updated: number; unreadCount: number }>> {
  const result = await withWriteLock(() =>
    db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  );
  return { ok: true, updated: result.rowsAffected, unreadCount: 0 };
}
