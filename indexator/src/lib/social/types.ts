/**
 * DTOs of the social layer. Type-only and free of server code, so client components can import
 * them (`import type { CommentItem } from "@/lib/social/types"`).
 */

import type { ISODate } from "../engine/types";
import type { IndexOfTheDaySource } from "../domain/notifications";
import type { NotificationType } from "../domain/notifications";
import type { IndexColor } from "../domain/colors";
import type { IndexIconName } from "../domain/icons";
import type { IndexCardData, IndexCreator } from "../indices/types";

export type {
  FieldErrors,
  IndexCardData,
  MutationErrorCode,
  MutationResult,
  Viewer,
} from "../indices/types";
export type { NotificationType } from "../domain/notifications";
export type { IndexOfTheDaySource } from "../domain/notifications";

/** A person as lists, comments and notifications show them (same shape as an index's creator). */
export type UserSummary = IndexCreator;

/* ---------------------------------- engagement --------------------------------- */

export type IndexReactionKind = "follow" | "save" | "like";

/** State after a follow / save / like toggle. `count` is the new total for the index. */
export interface IndexReactionState {
  indexId: string;
  kind: IndexReactionKind;
  active: boolean;
  count: number;
}

/** State after following / unfollowing a creator. */
export interface UserFollowState {
  userId: string;
  following: boolean;
  /** The creator's follower count afterwards. */
  followersCount: number;
}

export interface IndexEngagementCounts {
  followers: number;
  likes: number;
  saves: number;
  /** Comments that are not deleted. */
  comments: number;
}

/* ----------------------------------- comments ---------------------------------- */

export interface CommentItem {
  id: string;
  indexId: string;
  /** `null` for a top-level comment. */
  parentId: string | null;
  /** `null` when deleted: render a "Comment deleted" placeholder, never the old text. */
  body: string | null;
  isDeleted: boolean;
  createdAt: Date;
  /** `null` when deleted. */
  author: UserSummary | null;
  /** The author is the index's creator (for a "Creator" badge). */
  isByIndexOwner: boolean;
  /** The viewer may delete it (its author, or the index's owner). */
  canDelete: boolean;
}

/** A top-level comment with its replies (oldest first). */
export interface CommentThread extends CommentItem {
  replies: CommentItem[];
}

export interface CommentPage {
  threads: CommentThread[];
  /** Pass back as `cursor` for the next (newer) threads; `null` at the end. */
  nextCursor: string | null;
  /** Visible (not deleted) comments on the index, replies included. */
  total: number;
}

/* ------------------------------------ views ------------------------------------ */

/** View counts of an index, shown to its owner only. Days are UTC. */
export interface IndexViewStats {
  /** Views in the 7 days up to and including today. */
  last7Days: number;
  /** Views in the 30 days up to and including today. */
  last30Days: number;
}

/* ---------------------------------- collections -------------------------------- */

export interface CollectionCover {
  id: string;
  slug: string;
  name: string;
  icon: IndexIconName;
  color: IndexColor;
}

export interface CollectionSummary {
  id: string;
  name: string;
  description: string;
  isPublic: boolean;
  /** Items the viewer may see. */
  itemCount: number;
  /** Up to four of those items, in collection order, for the cover mosaic. */
  covers: CollectionCover[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CollectionDetail extends CollectionSummary {
  owner: UserSummary;
  isOwner: boolean;
  /** In collection order; only indices visible to the viewer. */
  items: IndexCardData[];
}

/** One of the viewer's collections in the "Save to collection" menu. */
export interface CollectionMembership {
  id: string;
  name: string;
  isPublic: boolean;
  itemCount: number;
  containsIndex: boolean;
}

/* --------------------------------- notifications ------------------------------- */

export interface NotificationIndexSummary {
  id: string;
  slug: string;
  name: string;
  icon: IndexIconName;
  color: IndexColor;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  createdAt: Date;
  readAt: Date | null;
  isRead: boolean;
  /** `null` for system notifications (index of the day). */
  actor: UserSummary | null;
  index: NotificationIndexSummary | null;
  /** The comment or reply, when it still exists and is not deleted. */
  comment: { id: string; excerpt: string } | null;
  /** Ready-to-show sentence, e.g. "Ada Lovelace liked your index Clean Grid". */
  message: string;
  /** Where clicking it goes. */
  href: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor: string | null;
}

/* ----------------------------------- profiles ---------------------------------- */

export interface ProfileUser extends UserSummary {
  /** `null` when empty or hidden (private profile seen by someone else). */
  bio: string | null;
  isPrivate: boolean;
  joinedAt: Date | null;
}

export interface Profile {
  user: ProfileUser;
  isSelf: boolean;
  isFollowing: boolean;
  /**
   * A private profile seen by someone else: only the header (name, avatar, follow button) may be
   * shown; `counts` is `null`, `bio` and `joinedAt` are `null`, lists are hidden.
   */
  isRestricted: boolean;
  counts: { followers: number; following: number; publicIndices: number } | null;
}

export interface ProfileListUser extends UserSummary {
  bio: string | null;
  isPrivate: boolean;
  isSelf: boolean;
  /** The viewer follows this person. */
  isFollowing: boolean;
}

export interface ProfileUserPage {
  items: ProfileListUser[];
  nextCursor: string | null;
}

/* ----------------------------------- discovery --------------------------------- */

export type RecommendationReasonKind =
  "followed_creator" | "overlap" | "followed_category" | "interest" | "editor_pick" | "popular";

export interface Recommendation {
  index: IndexCardData;
  reason: { kind: RecommendationReasonKind; text: string };
}

export interface ActivityItem {
  /** Stable key for lists. */
  id: string;
  kind: "published" | "forked";
  at: Date;
  actor: UserSummary;
  index: IndexCardData;
  /** For `forked`: the original, when the viewer can still see it. */
  source: { slug: string; name: string } | null;
}

export interface ActivityPage {
  items: ActivityItem[];
  nextCursor: string | null;
}

export interface IndexOfTheDay {
  date: ISODate;
  source: IndexOfTheDaySource;
  /** A factual sentence on why it was picked. */
  blurb: string | null;
  index: IndexCardData;
}
