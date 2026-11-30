/**
 * Social layer (server-only): follows, saves, likes, comments, collections, notifications,
 * profiles and discovery (recommendations, activity feed, views, Index of the Day).
 *
 *   import { getProfile, listComments, getIndexOfTheDay } from "@/lib/social";
 *
 * ACCESS — every read takes a `Viewer` (`{ id } | null`, from `getViewer()`) and never returns an
 * index the viewer may not see (the rule of `@/lib/indices`: owner, or public AND published).
 * Engaging with an index the actor cannot see is "not found". Every mutation takes the acting
 * user's id and an untrusted input object (validated with the zod schemas of `./schemas`) and
 * returns `MutationResult<T>`: `{ ok: true, … }` or `{ ok: false, code, error, fieldErrors? }`.
 *
 * NOTIFICATIONS — created inside the transaction of their event, never for self-actions,
 * de-duplicated (like → unlike → like notifies once), and only when the recipient's preference
 * for the type is on. The index services call `onIndexPublished` / `onIndexForked`
 * (`./hooks`) themselves.
 *
 * REQUEST TIME — reads await the `io()` marker of `@/lib/indices`; call them inside
 * `<Suspense>`. Nothing here is safe to cache for a signed-in viewer.
 *
 * Related entry points
 * - `@/lib/social/actions` — server actions (`'use server'`) for every mutation.
 * - `@/lib/social/types`   — DTOs, type-only, importable from client components.
 * - `@/lib/social/schemas` — zod input schemas and limits shared with client forms.
 */

import "server-only";

/* ---------------------------------- engagement --------------------------------- */

export {
  /** `getIndexEngagementCounts(indexId, viewer)` → followers, likes, saves, comments, or `null`. */
  getIndexEngagementCounts,
  /** `getUserFollowCounts(userId)` → `{ followers, following }` (no privacy check). */
  getUserFollowCounts,
  /** `isFollowingUser(viewer, userId)` → boolean. */
  isFollowingUser,
  /** `setIndexFollow(userId, { indexId, active })` → `IndexReactionState`. */
  setIndexFollow,
  /** `setIndexLike(userId, { indexId, active })` → `IndexReactionState`. */
  setIndexLike,
  /** `setIndexReaction(userId, "follow" | "save" | "like", { indexId, active })`. */
  setIndexReaction,
  /** `setIndexSave(userId, { indexId, active })` → `IndexReactionState`. */
  setIndexSave,
  /** `setUserFollow(userId, { userId: target, following })` → `UserFollowState`. */
  setUserFollow,
} from "./engagement";

/* ----------------------------------- comments ---------------------------------- */

export {
  /** `addComment(userId, { indexId, body, parentId? })` → `{ comment }`; rate-limited. */
  addComment,
  /** `deleteComment(userId, { commentId })` — author or index owner; soft. */
  deleteComment,
  /** `listComments(indexId, viewer, { cursor?, limit? })` → `CommentPage`, or `null`. */
  listComments,
} from "./comments";

/* ---------------------------------- collections -------------------------------- */

export {
  /** `addToCollection(userId, { collectionId, indexId })` → `{ itemCount }`. Idempotent. */
  addToCollection,
  /** `createCollection(userId, { name, description?, isPublic?, indexId? })` → `{ id }`. */
  createCollection,
  /** `deleteCollection(userId, { id })`. */
  deleteCollection,
  /** `getCollection(id, viewer)` → `CollectionDetail`, or `null` when not visible. */
  getCollection,
  /** `getCollectionsForIndex(userId, indexId)` → the save menu, or `null`. */
  getCollectionsForIndex,
  /** `listUserCollections(ownerId, viewer)` → `CollectionSummary[]`. */
  listUserCollections,
  /** `removeFromCollection(userId, { collectionId, indexId })`. Idempotent. */
  removeFromCollection,
  /** `reorderCollection(userId, { collectionId, indexIds })` — all shown items, new order. */
  reorderCollection,
  /** `updateCollection(userId, { id, name?, description?, isPublic? })`. */
  updateCollection,
} from "./collections";

/* --------------------------------- notifications ------------------------------- */

export {
  /** `getUnreadNotificationCount(userId)` → number for the bell badge. */
  getUnreadNotificationCount,
  /** `listNotifications(userId, { cursor?, limit? })` → `NotificationPage`, newest first. */
  listNotifications,
  /** `markAllNotificationsRead(userId)`. */
  markAllNotificationsRead,
  /** `markNotificationRead(userId, { id })`. */
  markNotificationRead,
} from "./notifications";

export {
  /** Hook for the index services: an index became public (notifies the creator's followers). */
  onIndexPublished,
  /** Hook for the index services: an index was duplicated (notifies the source's creator). */
  onIndexForked,
} from "./hooks";

/* ----------------------------------- profiles ---------------------------------- */

export {
  /** `getProfile(username, viewer)` → `Profile` (minimal when private to the viewer), or `null`. */
  getProfile,
  /** `listFollowers(userId, viewer, { cursor?, limit? })` → page, or `null` when hidden. */
  listFollowers,
  /** `listFollowing(userId, viewer, { cursor?, limit? })` → page, or `null` when hidden. */
  listFollowing,
  /** `listProfileFollowedIndices(userId, viewer, opts)` → `IndexCardPage`, or `null` when hidden. */
  listProfileFollowedIndices,
} from "./profiles";

/* ----------------------------------- discovery --------------------------------- */

export {
  /** `getActivityFeed(viewer, { cursor?, limit? })` → followed creators' new indices. */
  getActivityFeed,
  /** `getIndexOfTheDay(date, viewer?)` → decides once per date, race-safe; never reads the clock. */
  getIndexOfTheDay,
  /** `getRecommendedIndices(viewer, { limit? })` → `Recommendation[]`, each with a reason. */
  getRecommendedIndices,
  INDEX_OF_THE_DAY_COOLDOWN_DAYS,
  /** `listRecentIndicesOfTheDay(date, viewer?, limit?)` → past picks, newest first. */
  listRecentIndicesOfTheDay,
  /** `getIndexViewStats(indexId, viewer, { day? })` → views of the last 7 / 30 days; owner only. */
  getIndexViewStats,
  /** `recordIndexView(indexId, viewer, { day? })` → counted? (owner views are not). */
  recordIndexView,
  /** `setEditorialIndexOfTheDay({ date, indexId, blurb? })` — seeds / admin only. */
  setEditorialIndexOfTheDay,
} from "./discovery";

/* ------------------------------------ sitemap ---------------------------------- */

export {
  /** `listSitemapEntries()` → public, published index slugs and public usernames (sitemap.xml). */
  listSitemapEntries,
  type SitemapEntries,
  type SitemapIndexEntry,
  type SitemapProfileEntry,
} from "./sitemap";

/* ------------------------------- schemas and types ----------------------------- */

export {
  COMMENT_MAX_LENGTH,
  COMMENT_RATE_LIMIT,
  MAX_COLLECTION_ITEMS,
  MAX_COLLECTIONS_PER_USER,
} from "./schemas";
export type {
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
export type {
  ActivityItem,
  ActivityPage,
  CollectionCover,
  CollectionDetail,
  CollectionMembership,
  CollectionSummary,
  CommentItem,
  CommentPage,
  CommentThread,
  IndexEngagementCounts,
  IndexOfTheDay,
  IndexReactionKind,
  IndexReactionState,
  IndexViewStats,
  NotificationIndexSummary,
  NotificationItem,
  NotificationPage,
  Profile,
  ProfileListUser,
  ProfileUser,
  ProfileUserPage,
  Recommendation,
  RecommendationReasonKind,
  UserFollowState,
  UserSummary,
} from "./types";
