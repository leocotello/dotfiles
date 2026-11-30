/**
 * Creating notifications. Always called with the transaction of the event that causes them, so a
 * notification exists exactly when its event was committed.
 *
 * Rules applied here, for every type:
 * - never for a self-action (actor = recipient);
 * - only when the recipient's preference for the type is on (`users.preferences.notifications`);
 * - de-duplicated by `dedupeKey` per recipient: repeating an event (like → unlike → like) never
 *   creates a second notification.
 *
 * Imports nothing but the database and domain constants: `@/lib/indices` calls into it.
 */

import "server-only";

import { inArray } from "drizzle-orm";

import { notifications, users, type DbExecutor, type NotificationData } from "@/lib/db";
import type { NotificationType } from "@/lib/domain/notifications";
import { resolvePreferences } from "@/lib/domain/preferences";

export interface NotificationEvent {
  type: NotificationType;
  /** `null` for system events (index of the day). */
  actorId: string | null;
  indexId?: string | null;
  commentId?: string | null;
  data?: NotificationData | null;
  /** Identifies the event; the same key never notifies the same recipient twice. */
  dedupeKey: string;
}

/** Dedupe keys, one place so producers and tests agree. */
export const dedupeKeys = {
  newFollower: (actorId: string) => `new_follower:${actorId}`,
  indexFollowed: (actorId: string, indexId: string) => `index_followed:${actorId}:${indexId}`,
  indexLiked: (actorId: string, indexId: string) => `index_liked:${actorId}:${indexId}`,
  indexCommented: (commentId: string) => `index_commented:${commentId}`,
  commentReplied: (replyId: string) => `comment_replied:${replyId}`,
  indexForked: (actorId: string, sourceId: string) => `index_forked:${actorId}:${sourceId}`,
  indexOfTheDay: (date: string) => `index_featured:iotd:${date}`,
  creatorPublished: (indexId: string) => `followed_creator_published:${indexId}`,
};

/**
 * Notifies each recipient of one event (self, opted-out and already-notified recipients are
 * skipped). Returns how many notifications were created.
 */
export async function notifyMany(
  executor: DbExecutor,
  recipientIds: readonly string[],
  event: NotificationEvent,
): Promise<number> {
  const candidates = [...new Set(recipientIds)].filter((id) => id !== event.actorId);
  if (candidates.length === 0) return 0;

  const recipients = await executor
    .select({ id: users.id, preferences: users.preferences })
    .from(users)
    .where(inArray(users.id, candidates));
  const wanted = recipients
    .filter((row) => resolvePreferences(row.preferences).notifications[event.type])
    .map((row) => row.id);
  if (wanted.length === 0) return 0;

  const created = await executor
    .insert(notifications)
    .values(
      wanted.map((userId) => ({
        userId,
        type: event.type,
        actorId: event.actorId,
        indexId: event.indexId ?? null,
        commentId: event.commentId ?? null,
        data: event.data ?? null,
        dedupeKey: event.dedupeKey,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  return created.length;
}

/** Notifies one recipient; `true` when a notification was created. */
export async function notify(
  executor: DbExecutor,
  recipientId: string,
  event: NotificationEvent,
): Promise<boolean> {
  return (await notifyMany(executor, [recipientId], event)) > 0;
}
