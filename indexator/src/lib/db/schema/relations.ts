/**
 * Relations for Drizzle's relational query API (`db.query.<table>.findMany({ with: … })`).
 * They describe how tables join; the constraints themselves live on the tables.
 */

import { relations } from "drizzle-orm";

import {
  oauthAccounts,
  passwordResetTokens,
  sessions,
  users,
} from "./accounts";
import {
  indexConstituents,
  indexStats,
  indexValues,
  indexVersions,
  indices,
} from "./indices";
import {
  benchmarks,
  companies,
  dailyBars,
  exchanges,
  securities,
  securityFundamentals,
} from "./market";
import {
  collectionItems,
  collections,
  comments,
  indexFollows,
  indexLikes,
  indexOfTheDay,
  indexSaves,
  indexViews,
  notifications,
  userFollows,
} from "./social";

/* ----------------------------------- accounts ---------------------------------- */

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  passwordResetTokens: many(passwordResetTokens),
  oauthAccounts: many(oauthAccounts),
  indices: many(indices),
  indexFollows: many(indexFollows),
  indexSaves: many(indexSaves),
  indexLikes: many(indexLikes),
  /** Rows where this user is the one being followed. */
  followers: many(userFollows, { relationName: "userFollowsFollowing" }),
  /** Rows where this user is the one following. */
  following: many(userFollows, { relationName: "userFollowsFollower" }),
  comments: many(comments),
  collections: many(collections),
  notifications: many(notifications, { relationName: "notificationRecipient" }),
  triggeredNotifications: many(notifications, { relationName: "notificationActor" }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const passwordResetTokensRelations = relations(passwordResetTokens, ({ one }) => ({
  user: one(users, { fields: [passwordResetTokens.userId], references: [users.id] }),
}));

export const oauthAccountsRelations = relations(oauthAccounts, ({ one }) => ({
  user: one(users, { fields: [oauthAccounts.userId], references: [users.id] }),
}));

/* ------------------------------------ market ----------------------------------- */

export const exchangesRelations = relations(exchanges, ({ many }) => ({
  securities: many(securities),
}));

export const companiesRelations = relations(companies, ({ many }) => ({
  securities: many(securities),
}));

export const securitiesRelations = relations(securities, ({ one, many }) => ({
  company: one(companies, { fields: [securities.companyId], references: [companies.id] }),
  exchange: one(exchanges, { fields: [securities.mic], references: [exchanges.mic] }),
  fundamentals: one(securityFundamentals, {
    fields: [securities.id],
    references: [securityFundamentals.securityId],
  }),
  dailyBars: many(dailyBars),
  constituentOf: many(indexConstituents),
  benchmarks: many(benchmarks),
}));

export const benchmarksRelations = relations(benchmarks, ({ one, many }) => ({
  security: one(securities, { fields: [benchmarks.securityId], references: [securities.id] }),
  indices: many(indices),
}));

export const dailyBarsRelations = relations(dailyBars, ({ one }) => ({
  security: one(securities, { fields: [dailyBars.securityId], references: [securities.id] }),
}));

export const securityFundamentalsRelations = relations(securityFundamentals, ({ one }) => ({
  security: one(securities, {
    fields: [securityFundamentals.securityId],
    references: [securities.id],
  }),
}));

/* ------------------------------------ indices ---------------------------------- */

export const indicesRelations = relations(indices, ({ one, many }) => ({
  owner: one(users, { fields: [indices.ownerId], references: [users.id] }),
  benchmark: one(benchmarks, { fields: [indices.benchmarkId], references: [benchmarks.id] }),
  /** The index this one was duplicated from. */
  forkedFrom: one(indices, {
    fields: [indices.forkedFromId],
    references: [indices.id],
    relationName: "indexForks",
  }),
  /** Indices duplicated from this one. */
  forks: many(indices, { relationName: "indexForks" }),
  currentVersion: one(indexVersions, {
    fields: [indices.currentVersionId],
    references: [indexVersions.id],
    relationName: "indexCurrentVersion",
  }),
  versions: many(indexVersions, { relationName: "indexVersions" }),
  values: many(indexValues),
  stats: one(indexStats, { fields: [indices.id], references: [indexStats.indexId] }),
  follows: many(indexFollows),
  saves: many(indexSaves),
  likes: many(indexLikes),
  comments: many(comments),
  collectionItems: many(collectionItems),
  views: many(indexViews),
  featuredOn: many(indexOfTheDay),
  notifications: many(notifications),
}));

export const indexVersionsRelations = relations(indexVersions, ({ one, many }) => ({
  index: one(indices, {
    fields: [indexVersions.indexId],
    references: [indices.id],
    relationName: "indexVersions",
  }),
  /** The indices (at most one) whose current version this is. */
  currentFor: many(indices, { relationName: "indexCurrentVersion" }),
  constituents: many(indexConstituents),
}));

export const indexConstituentsRelations = relations(indexConstituents, ({ one }) => ({
  version: one(indexVersions, {
    fields: [indexConstituents.versionId],
    references: [indexVersions.id],
  }),
  security: one(securities, {
    fields: [indexConstituents.securityId],
    references: [securities.id],
  }),
}));

export const indexValuesRelations = relations(indexValues, ({ one }) => ({
  index: one(indices, { fields: [indexValues.indexId], references: [indices.id] }),
}));

export const indexStatsRelations = relations(indexStats, ({ one }) => ({
  index: one(indices, { fields: [indexStats.indexId], references: [indices.id] }),
}));

/* ------------------------------------- social ---------------------------------- */

export const indexFollowsRelations = relations(indexFollows, ({ one }) => ({
  user: one(users, { fields: [indexFollows.userId], references: [users.id] }),
  index: one(indices, { fields: [indexFollows.indexId], references: [indices.id] }),
}));

export const indexSavesRelations = relations(indexSaves, ({ one }) => ({
  user: one(users, { fields: [indexSaves.userId], references: [users.id] }),
  index: one(indices, { fields: [indexSaves.indexId], references: [indices.id] }),
}));

export const indexLikesRelations = relations(indexLikes, ({ one }) => ({
  user: one(users, { fields: [indexLikes.userId], references: [users.id] }),
  index: one(indices, { fields: [indexLikes.indexId], references: [indices.id] }),
}));

export const userFollowsRelations = relations(userFollows, ({ one }) => ({
  follower: one(users, {
    fields: [userFollows.followerId],
    references: [users.id],
    relationName: "userFollowsFollower",
  }),
  following: one(users, {
    fields: [userFollows.followingId],
    references: [users.id],
    relationName: "userFollowsFollowing",
  }),
}));

export const commentsRelations = relations(comments, ({ one, many }) => ({
  index: one(indices, { fields: [comments.indexId], references: [indices.id] }),
  author: one(users, { fields: [comments.userId], references: [users.id] }),
  parent: one(comments, {
    fields: [comments.parentId],
    references: [comments.id],
    relationName: "commentReplies",
  }),
  replies: many(comments, { relationName: "commentReplies" }),
  notifications: many(notifications),
}));

export const collectionsRelations = relations(collections, ({ one, many }) => ({
  owner: one(users, { fields: [collections.userId], references: [users.id] }),
  items: many(collectionItems),
}));

export const collectionItemsRelations = relations(collectionItems, ({ one }) => ({
  collection: one(collections, {
    fields: [collectionItems.collectionId],
    references: [collections.id],
  }),
  index: one(indices, { fields: [collectionItems.indexId], references: [indices.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, {
    fields: [notifications.userId],
    references: [users.id],
    relationName: "notificationRecipient",
  }),
  actor: one(users, {
    fields: [notifications.actorId],
    references: [users.id],
    relationName: "notificationActor",
  }),
  index: one(indices, { fields: [notifications.indexId], references: [indices.id] }),
  comment: one(comments, { fields: [notifications.commentId], references: [comments.id] }),
}));

export const indexViewsRelations = relations(indexViews, ({ one }) => ({
  index: one(indices, { fields: [indexViews.indexId], references: [indices.id] }),
}));

export const indexOfTheDayRelations = relations(indexOfTheDay, ({ one }) => ({
  index: one(indices, { fields: [indexOfTheDay.indexId], references: [indices.id] }),
}));
