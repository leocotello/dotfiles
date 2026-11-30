"use server";

/**
 * Server actions of the social layer. Each one authenticates the caller, applies a rate limit,
 * hands the untrusted input to the service (which validates and authorises it), then expires
 * what the change made stale and refreshes the client router.
 *
 * Call them from client code with a plain object; every action returns a `MutationResult`:
 * `{ ok: true, … }` or `{ ok: false, code, error, fieldErrors? }`.
 */

import { refresh, updateTag } from "next/cache";

import { getViewer } from "@/lib/auth";
import { getClientIp } from "@/lib/auth/cookies";
import { indexCacheTag, INDICES_CACHE_TAG } from "@/lib/indices/cache-tags";

import {
  addToCollection,
  createCollection,
  deleteCollection,
  getCollectionsForIndex,
  removeFromCollection,
  reorderCollection,
  updateCollection,
} from "./collections";
import { addComment, deleteComment } from "./comments";
import { recordIndexView } from "./discovery";
import { setIndexReaction, setUserFollow } from "./engagement";
import { failure, limitOrFailure, type Failure } from "./internal";
import { markAllNotificationsRead, markNotificationRead } from "./notifications";
import type {
  AddCommentInput,
  CollectionIdInput,
  CollectionItemInput,
  CommentIdInput,
  CreateCollectionInput,
  IndexReactionInput,
  NotificationIdInput,
  ReorderCollectionInput,
  UpdateCollectionInput,
  UserFollowInput,
} from "./schemas";
import type {
  CollectionMembership,
  CommentItem,
  IndexReactionKind,
  IndexReactionState,
  MutationResult,
  UserFollowState,
} from "./types";

const MINUTE = 60;

const SIGNED_OUT = failure("unauthenticated", "Please sign in to continue.");

/** The signed-in user's id, or the failure to return when signed out or too fast. */
async function actor(
  action: string,
  limit: number,
  windowSeconds: number,
): Promise<{ userId: string } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return SIGNED_OUT;
  const limited = await limitOrFailure(`social:${action}:${viewer.id}`, { limit, windowSeconds });
  return limited ?? { userId: viewer.id };
}

function idOf(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

/** Counts and viewer flags of an index changed (cards, detail, lists). */
function expireIndex(indexId: string): void {
  updateTag(indexCacheTag(indexId));
  updateTag(INDICES_CACHE_TAG);
}

async function reaction(
  kind: IndexReactionKind,
  input: IndexReactionInput,
): Promise<MutationResult<IndexReactionState>> {
  const who = await actor(`index-${kind}`, 120, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await setIndexReaction(who.userId, kind, input);
  if (result.ok) {
    expireIndex(result.indexId);
    refresh();
  }
  return result;
}

/** Follows (`active: true`) or unfollows an index the caller can see. */
export async function setIndexFollowAction(
  input: IndexReactionInput,
): Promise<MutationResult<IndexReactionState>> {
  return reaction("follow", input);
}

/** Saves or unsaves an index (saves are private to the caller). */
export async function setIndexSaveAction(
  input: IndexReactionInput,
): Promise<MutationResult<IndexReactionState>> {
  return reaction("save", input);
}

/** Likes or unlikes an index. */
export async function setIndexLikeAction(
  input: IndexReactionInput,
): Promise<MutationResult<IndexReactionState>> {
  return reaction("like", input);
}

/** Follows (`following: true`) or unfollows another user. */
export async function setUserFollowAction(
  input: UserFollowInput,
): Promise<MutationResult<UserFollowState>> {
  const who = await actor("user-follow", 60, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await setUserFollow(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Posts a comment, or a reply with `parentId`. Limited to 10 per minute per user. */
export async function addCommentAction(
  input: AddCommentInput,
): Promise<MutationResult<{ comment: CommentItem }>> {
  const viewer = await getViewer();
  if (!viewer) return SIGNED_OUT;
  const result = await addComment(viewer.id, input);
  if (result.ok) {
    expireIndex(result.comment.indexId);
    refresh();
  }
  return result;
}

/** Deletes a comment (its author or the index's creator). */
export async function deleteCommentAction(
  input: CommentIdInput,
): Promise<MutationResult<{ commentId: string; indexId: string }>> {
  const who = await actor("comment-delete", 60, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await deleteComment(who.userId, input);
  if (result.ok) {
    expireIndex(result.indexId);
    refresh();
  }
  return result;
}

/** Creates a collection (optionally with a first index). */
export async function createCollectionAction(
  input: CreateCollectionInput,
): Promise<MutationResult<{ id: string; name: string; isPublic: boolean }>> {
  const who = await actor("collection-create", 30, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await createCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Renames / re-describes / changes the visibility of one of the caller's collections. */
export async function updateCollectionAction(
  input: UpdateCollectionInput,
): Promise<MutationResult<{ id: string; name: string; description: string; isPublic: boolean }>> {
  const who = await actor("collection-edit", 120, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await updateCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Deletes one of the caller's collections. */
export async function deleteCollectionAction(
  input: CollectionIdInput,
): Promise<MutationResult<{ id: string }>> {
  const who = await actor("collection-edit", 120, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await deleteCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Adds an index to one of the caller's collections. */
export async function addToCollectionAction(
  input: CollectionItemInput,
): Promise<MutationResult<{ collectionId: string; indexId: string; itemCount: number }>> {
  const who = await actor("collection-items", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await addToCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Removes an index from one of the caller's collections. */
export async function removeFromCollectionAction(
  input: CollectionItemInput,
): Promise<MutationResult<{ collectionId: string; indexId: string; itemCount: number }>> {
  const who = await actor("collection-items", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await removeFromCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Puts the items of one of the caller's collections in a new order. */
export async function reorderCollectionAction(
  input: ReorderCollectionInput,
): Promise<MutationResult<{ collectionId: string; indexIds: string[] }>> {
  const who = await actor("collection-items", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await reorderCollection(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** The caller's collections with whether each holds the index (loads the save menu). */
export async function getCollectionsForIndexAction(input: {
  indexId: string;
}): Promise<MutationResult<{ collections: CollectionMembership[] }>> {
  const who = await actor("collection-menu", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  const indexId = idOf(input, "indexId");
  const collections = indexId ? await getCollectionsForIndex(who.userId, indexId) : null;
  if (!collections) return failure("not_found", "This index does not exist.");
  return { ok: true, collections };
}

/** Marks one notification as read. */
export async function markNotificationReadAction(
  input: NotificationIdInput,
): Promise<MutationResult<{ id: string; unreadCount: number }>> {
  const who = await actor("notifications", 600, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await markNotificationRead(who.userId, input);
  if (result.ok) refresh();
  return result;
}

/** Marks every notification of the caller as read. */
export async function markAllNotificationsReadAction(): Promise<
  MutationResult<{ updated: number; unreadCount: number }>
> {
  const who = await actor("notifications", 600, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await markAllNotificationsRead(who.userId);
  if (result.ok) refresh();
  return result;
}

/**
 * Counts a view of an index; call once from the index page after it has rendered (guests too).
 * At most one counted view per visitor and index every 30 minutes; the owner's views never count.
 * Does not refresh anything.
 */
export async function recordIndexViewAction(input: {
  indexId: string;
}): Promise<MutationResult<{ counted: boolean }>> {
  const indexId = idOf(input, "indexId");
  if (!indexId || indexId.length > 64) return failure("invalid", "Missing index.");
  const viewer = await getViewer();
  const visitor = viewer ? viewer.id : `ip:${await getClientIp()}`;
  const limited = await limitOrFailure(`view:${visitor}:${indexId}`, {
    limit: 1,
    windowSeconds: 30 * MINUTE,
  });
  if (limited) return { ok: true, counted: false };
  return { ok: true, counted: await recordIndexView(indexId, viewer) };
}
