/**
 * Social layer: follows, saves, likes, comments, collections, notifications, view counters and
 * the index of the day.
 *
 * None of these rows grants access to an index. Queries that list or count them for a viewer
 * must still join `indices` and apply the visibility rule (see `indices.ts`).
 */

import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

import { INDEX_OF_THE_DAY_SOURCES, NOTIFICATION_TYPES } from "../../domain/notifications";
import type { ISODate } from "../../engine/types";
import { users } from "./accounts";
import {
  boolean,
  createdAt,
  id,
  isoDateShape,
  json,
  notBlank,
  nowMs,
  oneOf,
  timestamp,
  updatedAt,
} from "./columns";
import { indices } from "./indices";

/** Free-form context a notification needs to render (snapshot of names, excerpts…). */
export type NotificationData = Record<string, unknown>;

/** "I want updates on this index": drives the Following tab and follower counts. */
export const indexFollows = sqliteTable(
  "index_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.indexId] }),
    index("index_follows_index_idx").on(table.indexId, table.createdAt),
    index("index_follows_user_idx").on(table.userId, table.createdAt),
  ],
);

/** Private bookmark: drives the Saved tab. */
export const indexSaves = sqliteTable(
  "index_saves",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.indexId] }),
    index("index_saves_index_idx").on(table.indexId, table.createdAt),
    index("index_saves_user_idx").on(table.userId, table.createdAt),
  ],
);

export const indexLikes = sqliteTable(
  "index_likes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.indexId] }),
    index("index_likes_index_idx").on(table.indexId, table.createdAt),
    index("index_likes_user_idx").on(table.userId, table.createdAt),
  ],
);

/** `followerId` follows the creator `followingId`. */
export const userFollows = sqliteTable(
  "user_follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followingId: text("following_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.followingId] }),
    index("user_follows_following_idx").on(table.followingId, table.createdAt),
    index("user_follows_follower_idx").on(table.followerId, table.createdAt),
    check("user_follows_not_self", sql`${table.followerId} <> ${table.followingId}`),
  ],
);

/**
 * Comments on an index, with one level of replies: a reply's `parentId` points at a top-level
 * comment (the application rejects replies to replies). Deleting is soft (`deletedAt`) so a
 * thread keeps its shape; a deleted comment's body must not be shown.
 */
export const comments = sqliteTable(
  "comments",
  {
    id: id(),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    body: text("body").notNull(),
    createdAt: createdAt(),
    deletedAt: timestamp("deleted_at"),
  },
  (table) => [
    index("comments_index_idx").on(table.indexId, table.createdAt),
    index("comments_parent_idx").on(table.parentId, table.createdAt),
    index("comments_user_idx").on(table.userId, table.createdAt),
    notBlank("comments_body_not_blank", table.body),
    check("comments_not_own_parent", sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`),
  ],
);

export const collections = sqliteTable(
  "collections",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** A public collection is visible on its owner's profile; its private indices never are. */
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("collections_user_idx").on(table.userId, table.updatedAt),
    notBlank("collections_name_not_blank", table.name),
  ],
);

export const collectionItems = sqliteTable(
  "collection_items",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    /** Manual order within the collection, starting at 0. */
    position: integer("position").notNull().default(0),
    addedAt: timestamp("added_at").notNull().default(nowMs),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.indexId] }),
    index("collection_items_index_idx").on(table.indexId),
    index("collection_items_position_idx").on(table.collectionId, table.position),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: id(),
    /** The recipient. */
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", { enum: NOTIFICATION_TYPES }).notNull(),
    /** Who caused it; `null` for system notifications (e.g. an editorial feature). */
    actorId: text("actor_id").references(() => users.id, { onDelete: "cascade" }),
    indexId: text("index_id").references(() => indices.id, { onDelete: "cascade" }),
    commentId: text("comment_id").references(() => comments.id, { onDelete: "cascade" }),
    data: json("data").$type<NotificationData>(),
    /**
     * Identifies the event a notification is about (e.g. `index_liked:<actor>:<index>`), so
     * repeating it — like, unlike, like again — never creates a second notification. Unique per
     * recipient; `null` means "never de-duplicated".
     */
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("notifications_user_idx").on(table.userId, table.createdAt),
    index("notifications_unread_idx").on(table.userId, table.readAt),
    index("notifications_actor_idx").on(table.actorId),
    index("notifications_index_idx").on(table.indexId),
    index("notifications_comment_idx").on(table.commentId),
    uniqueIndex("notifications_dedupe_unique").on(table.userId, table.dedupeKey),
  ],
);

/** Daily view counter per index (UTC day); one input of the trending score. */
export const indexViews = sqliteTable(
  "index_views",
  {
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    day: text("day").$type<ISODate>().notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.indexId, table.day] }),
    index("index_views_day_idx").on(table.day),
    isoDateShape("index_views_day_shape", table.day),
    check("index_views_count_not_negative", sql`${table.count} >= 0`),
  ],
);

/** One featured index per calendar day, picked by the editorial team or by community activity. */
export const indexOfTheDay = sqliteTable(
  "index_of_the_day",
  {
    date: text("date").$type<ISODate>().primaryKey(),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    source: text("source", { enum: INDEX_OF_THE_DAY_SOURCES }).notNull(),
    /** A sentence on why it was picked. */
    blurb: text("blurb"),
  },
  (table) => [
    index("index_of_the_day_index_idx").on(table.indexId),
    isoDateShape("index_of_the_day_date_shape", table.date),
    oneOf("index_of_the_day_source_valid", table.source, INDEX_OF_THE_DAY_SOURCES),
  ],
);
