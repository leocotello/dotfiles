/**
 * Comments on indices: one level of replies, soft deletion, oldest-first threads.
 *
 * Who may do what:
 * - comment / reply: any signed-in user who can see the index (rate-limited per user);
 * - delete: the comment's author or the index's owner. Deleting is soft: the text is gone for
 *   good, but a deleted comment that has replies stays as a placeholder so its replies keep their
 *   context. A deleted comment without visible replies is not listed at all.
 */

import "server-only";

import { and, asc, count, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import { comments, db, notifications, users, type Comment } from "@/lib/db";
import { requestTime } from "@/lib/indices/request-time";
import { writeTransaction } from "@/lib/indices/write-lock";

import {
  decodeCursor,
  encodeCursor,
  failure,
  INDEX_NOT_FOUND,
  invalidInput,
  limitOrFailure,
  pageSize,
  toUserSummary,
  userSummaryColumns,
  visibleIndex,
} from "./internal";
import { dedupeKeys, notify } from "./notify";
import { addCommentSchema, COMMENT_RATE_LIMIT, commentIdSchema } from "./schemas";
import type {
  CommentItem,
  CommentPage,
  CommentThread,
  MutationResult,
  UserSummary,
  Viewer,
} from "./types";

const COMMENT_NOT_FOUND = failure("not_found", "This comment does not exist.");

function toItem(
  row: Comment,
  author: UserSummary,
  context: { ownerId: string; viewer: Viewer },
): CommentItem {
  const deleted = row.deletedAt !== null;
  const viewerId = context.viewer?.id ?? null;
  return {
    id: row.id,
    indexId: row.indexId,
    parentId: row.parentId,
    body: deleted ? null : row.body,
    isDeleted: deleted,
    createdAt: row.createdAt,
    author: deleted ? null : author,
    isByIndexOwner: !deleted && row.userId === context.ownerId,
    canDelete:
      !deleted && viewerId !== null && (viewerId === row.userId || viewerId === context.ownerId),
  };
}

/**
 * Posts a comment on an index, or a reply when `parentId` is given. A reply to a reply joins the
 * same thread (there is one level of replies) and notifies the person replied to
 * (`comment_replied`); the index's creator gets `index_commented` for every comment or reply that
 * is not their own (but not twice for the same reply).
 */
export async function addComment(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ comment: CommentItem }>> {
  const parsed = addCommentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { indexId, body, parentId } = parsed.data;

  const limited = await limitOrFailure(`comment:${userId}`, COMMENT_RATE_LIMIT);
  if (limited) return limited;

  const outcome = await writeTransaction(async (tx) => {
    const index = await visibleIndex(tx, indexId, { id: userId });
    if (!index) return "index_missing" as const;

    let rootId: string | null = null;
    let repliedTo: string | null = null;
    if (parentId) {
      const [parent] = await tx
        .select()
        .from(comments)
        .where(and(eq(comments.id, parentId), eq(comments.indexId, indexId)))
        .limit(1);
      if (!parent) return "parent_missing" as const;
      if (parent.deletedAt !== null) return "parent_deleted" as const;
      rootId = parent.parentId ?? parent.id;
      repliedTo = parent.userId;
    }

    const [row] = await tx
      .insert(comments)
      .values({ indexId, userId, parentId: rootId, body })
      .returning();
    const [author] = await tx
      .select(userSummaryColumns)
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (repliedTo) {
      await notify(tx, repliedTo, {
        type: "comment_replied",
        actorId: userId,
        indexId,
        commentId: row.id,
        dedupeKey: dedupeKeys.commentReplied(row.id),
      });
    }
    if (index.ownerId !== repliedTo) {
      await notify(tx, index.ownerId, {
        type: "index_commented",
        actorId: userId,
        indexId,
        commentId: row.id,
        dedupeKey: dedupeKeys.indexCommented(row.id),
      });
    }
    return { row, author: toUserSummary(author), ownerId: index.ownerId };
  });

  if (outcome === "index_missing") return INDEX_NOT_FOUND;
  if (outcome === "parent_missing") return COMMENT_NOT_FOUND;
  if (outcome === "parent_deleted") {
    return failure("conflict", "This comment was deleted, so it can no longer be replied to.");
  }
  return {
    ok: true,
    comment: toItem(outcome.row, outcome.author, {
      ownerId: outcome.ownerId,
      viewer: { id: userId },
    }),
  };
}

/**
 * Soft-deletes a comment: allowed for its author and for the index's owner. Its notifications are
 * removed with it. Deleting an already deleted comment succeeds.
 */
export async function deleteComment(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ commentId: string; indexId: string }>> {
  const parsed = commentIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { commentId } = parsed.data;

  const outcome = await writeTransaction(async (tx) => {
    const [row] = await tx.select().from(comments).where(eq(comments.id, commentId)).limit(1);
    if (!row) return null;
    const index = await visibleIndex(tx, row.indexId, { id: userId });
    if (!index) return null;
    if (row.userId !== userId && index.ownerId !== userId) return "forbidden" as const;
    if (row.deletedAt === null) {
      await tx.update(comments).set({ deletedAt: new Date() }).where(eq(comments.id, commentId));
      await tx.delete(notifications).where(eq(notifications.commentId, commentId));
    }
    return row.indexId;
  });

  if (outcome === null) return COMMENT_NOT_FOUND;
  if (outcome === "forbidden") {
    return failure("not_found", "Only the author or the index's creator can delete this comment.");
  }
  return { ok: true, commentId, indexId: outcome };
}

/**
 * A page of comment threads on an index, oldest first, each with all its visible replies (oldest
 * first). `null` when the index is not visible to `viewer`.
 */
export async function listComments(
  indexId: string,
  viewer: Viewer,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<CommentPage | null> {
  await requestTime();
  const index = await visibleIndex(db, indexId, viewer);
  if (!index) return null;
  const limit = pageSize(options.limit);
  const after = decodeCursor(options.cursor);
  const context = { ownerId: index.ownerId, viewer };

  const reply = alias(comments, "reply");
  const hasVisibleReply = sql`exists (select 1 from ${comments} as ${sql.identifier("reply")} where ${reply.parentId} = ${comments.id} and ${reply.deletedAt} is null)`;
  const afterCursor = after
    ? or(
        gt(comments.createdAt, new Date(after.time)),
        and(eq(comments.createdAt, new Date(after.time)), gt(comments.id, after.id)),
      )
    : undefined;

  const topRows = await db
    .select({ comment: comments, author: userSummaryColumns })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(
      and(
        eq(comments.indexId, indexId),
        isNull(comments.parentId),
        or(isNull(comments.deletedAt), hasVisibleReply),
        afterCursor,
      ),
    )
    .orderBy(asc(comments.createdAt), asc(comments.id))
    .limit(limit + 1);

  const page = topRows.slice(0, limit);
  const ids = page.map((row) => row.comment.id);
  const [replyRows, [totalRow]] = await Promise.all([
    ids.length
      ? db
          .select({ comment: comments, author: userSummaryColumns })
          .from(comments)
          .innerJoin(users, eq(users.id, comments.userId))
          .where(and(inArray(comments.parentId, ids), isNull(comments.deletedAt)))
          .orderBy(asc(comments.createdAt), asc(comments.id))
      : Promise.resolve([]),
    db
      .select({ value: count() })
      .from(comments)
      .where(and(eq(comments.indexId, indexId), isNull(comments.deletedAt))),
  ]);

  const repliesByParent = new Map<string, CommentItem[]>();
  for (const row of replyRows) {
    const list = repliesByParent.get(row.comment.parentId ?? "") ?? [];
    list.push(toItem(row.comment, toUserSummary(row.author), context));
    repliesByParent.set(row.comment.parentId ?? "", list);
  }
  const threads: CommentThread[] = page.map((row) => ({
    ...toItem(row.comment, toUserSummary(row.author), context),
    replies: repliesByParent.get(row.comment.id) ?? [],
  }));
  const last = page[page.length - 1];
  return {
    threads,
    nextCursor:
      topRows.length > limit && last
        ? encodeCursor(last.comment.createdAt.getTime(), last.comment.id)
        : null,
    total: totalRow?.value ?? 0,
  };
}
