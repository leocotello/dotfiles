/** Values of `notifications.type`. */
export const NOTIFICATION_TYPES = [
  "new_follower",
  "index_followed",
  "index_liked",
  "index_commented",
  "comment_replied",
  "index_forked",
  "index_featured",
  "followed_creator_published",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Label and explanation of each notification toggle in Settings → Notifications. */
export const NOTIFICATION_TYPE_LABELS: Record<
  NotificationType,
  { label: string; description: string }
> = {
  new_follower: {
    label: "New followers",
    description: "Someone starts following you.",
  },
  index_followed: {
    label: "Index follows",
    description: "Someone follows one of your indices.",
  },
  index_liked: {
    label: "Likes",
    description: "Someone likes one of your indices.",
  },
  index_commented: {
    label: "Comments",
    description: "Someone comments on one of your indices.",
  },
  comment_replied: {
    label: "Replies",
    description: "Someone replies to one of your comments.",
  },
  index_forked: {
    label: "Duplicates",
    description: "Someone creates their own version of one of your indices.",
  },
  index_featured: {
    label: "Features",
    description: "One of your indices is picked as Index of the Day or as an editor's pick.",
  },
  followed_creator_published: {
    label: "New indices from creators you follow",
    description: "A creator you follow publishes a new index.",
  },
};

export function isNotificationType(value: unknown): value is NotificationType {
  return typeof value === "string" && (NOTIFICATION_TYPES as readonly string[]).includes(value);
}

/** Values of `index_of_the_day.source`. */
export const INDEX_OF_THE_DAY_SOURCES = ["editorial", "community"] as const;
export type IndexOfTheDaySource = (typeof INDEX_OF_THE_DAY_SOURCES)[number];
