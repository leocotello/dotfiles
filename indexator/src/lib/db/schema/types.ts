/**
 * Row types inferred from the tables: `X` is what a SELECT returns, `NewX` what an INSERT accepts
 * (columns with defaults are optional). Type-only, so client code may import them too.
 */

import type {
  oauthAccounts,
  outboxEmails,
  passwordResetTokens,
  rateLimits,
  sessions,
  users,
} from "./accounts";
import type {
  indexConstituents,
  indexStats,
  indexValues,
  indexVersions,
  indices,
} from "./indices";
import type {
  benchmarks,
  companies,
  dailyBars,
  exchanges,
  fxRates,
  securities,
  securityFundamentals,
} from "./market";
import type {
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

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type NewPasswordResetToken = typeof passwordResetTokens.$inferInsert;
export type OAuthAccount = typeof oauthAccounts.$inferSelect;
export type NewOAuthAccount = typeof oauthAccounts.$inferInsert;
export type RateLimit = typeof rateLimits.$inferSelect;
export type NewRateLimit = typeof rateLimits.$inferInsert;
export type OutboxEmail = typeof outboxEmails.$inferSelect;
export type NewOutboxEmail = typeof outboxEmails.$inferInsert;

export type ExchangeRow = typeof exchanges.$inferSelect;
export type NewExchangeRow = typeof exchanges.$inferInsert;
export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;
export type Security = typeof securities.$inferSelect;
export type NewSecurity = typeof securities.$inferInsert;
export type BenchmarkRow = typeof benchmarks.$inferSelect;
export type NewBenchmarkRow = typeof benchmarks.$inferInsert;
export type DailyBarRow = typeof dailyBars.$inferSelect;
export type NewDailyBarRow = typeof dailyBars.$inferInsert;
export type FxRateRow = typeof fxRates.$inferSelect;
export type NewFxRateRow = typeof fxRates.$inferInsert;
export type SecurityFundamentals = typeof securityFundamentals.$inferSelect;
export type NewSecurityFundamentals = typeof securityFundamentals.$inferInsert;

export type Index = typeof indices.$inferSelect;
export type NewIndex = typeof indices.$inferInsert;
export type IndexVersion = typeof indexVersions.$inferSelect;
export type NewIndexVersion = typeof indexVersions.$inferInsert;
export type IndexConstituent = typeof indexConstituents.$inferSelect;
export type NewIndexConstituent = typeof indexConstituents.$inferInsert;
export type IndexValue = typeof indexValues.$inferSelect;
export type NewIndexValue = typeof indexValues.$inferInsert;
export type IndexStats = typeof indexStats.$inferSelect;
export type NewIndexStats = typeof indexStats.$inferInsert;

export type IndexFollow = typeof indexFollows.$inferSelect;
export type NewIndexFollow = typeof indexFollows.$inferInsert;
export type IndexSave = typeof indexSaves.$inferSelect;
export type NewIndexSave = typeof indexSaves.$inferInsert;
export type IndexLike = typeof indexLikes.$inferSelect;
export type NewIndexLike = typeof indexLikes.$inferInsert;
export type UserFollow = typeof userFollows.$inferSelect;
export type NewUserFollow = typeof userFollows.$inferInsert;
export type Comment = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
export type Collection = typeof collections.$inferSelect;
export type NewCollection = typeof collections.$inferInsert;
export type CollectionItem = typeof collectionItems.$inferSelect;
export type NewCollectionItem = typeof collectionItems.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type IndexView = typeof indexViews.$inferSelect;
export type NewIndexView = typeof indexViews.$inferInsert;
export type IndexOfTheDay = typeof indexOfTheDay.$inferSelect;
export type NewIndexOfTheDay = typeof indexOfTheDay.$inferInsert;

export type OAuthProviderId = OAuthAccount["provider"];
export type { SecurityType, SizeTier } from "../../market/types";
