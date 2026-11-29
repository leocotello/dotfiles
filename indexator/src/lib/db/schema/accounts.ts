/** Accounts: users, sessions, password resets, OAuth links, rate limits and the dev mail outbox. */

import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { DEFAULT_PLAN, PLAN_IDS } from "../../billing/plans";
import type { CategorySlug } from "../../domain/categories";
import { DEFAULT_INDEX_COLOR, INDEX_COLORS } from "../../domain/colors";
import type { StoredUserPreferences } from "../../domain/preferences";
import {
  boolean,
  createdAt,
  id,
  json,
  jsonDefault,
  notBlank,
  oneOf,
  timestamp,
  updatedAt,
} from "./columns";

export const OAUTH_PROVIDERS = ["google", "github"] as const;

export const users = sqliteTable(
  "users",
  {
    id: id(),
    /** Always stored lower-case. */
    email: text("email").notNull(),
    emailVerifiedAt: timestamp("email_verified_at"),
    /** `null` for accounts that only sign in through OAuth. */
    passwordHash: text("password_hash"),
    /** Always stored lower-case; `^[a-z0-9_]{3,20}$`. The public handle (`/u/<username>`). */
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    bio: text("bio").notNull().default(""),
    avatarColor: text("avatar_color", { enum: INDEX_COLORS }).notNull().default(DEFAULT_INDEX_COLOR),
    avatarUrl: text("avatar_url"),
    /** A private profile hides the user's lists (created / following / followers) from others. */
    isPrivate: boolean("is_private").notNull().default(false),
    /** Seeded, fictional sample profile. */
    isSample: boolean("is_sample").notNull().default(false),
    /** The official Indexator editorial account. */
    isEditorial: boolean("is_editorial").notNull().default(false),
    plan: text("plan", { enum: PLAN_IDS }).notNull().default(DEFAULT_PLAN),
    /** Category slugs picked during onboarding; drives recommendations. */
    interests: json("interests").$type<CategorySlug[]>().notNull().default(jsonDefault([])),
    /** Partial by design; read through `resolvePreferences()`. */
    preferences: json("preferences")
      .$type<StoredUserPreferences>()
      .notNull()
      .default(jsonDefault({})),
    /** `null` until the onboarding flow has been completed or skipped. */
    onboardedAt: timestamp("onboarded_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_username_unique").on(table.username),
    index("users_created_at_idx").on(table.createdAt),
    check("users_email_lowercase", sql`${table.email} = lower(${table.email})`),
    check(
      "users_username_format",
      sql`length(${table.username}) between 3 and 20 and ${table.username} not glob '*[^a-z0-9_]*'`,
    ),
    notBlank("users_display_name_not_blank", table.displayName),
    oneOf("users_plan_valid", table.plan, PLAN_IDS),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 hex digest of the cookie token; the raw token is never stored. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: createdAt(),
    userAgent: text("user_agent"),
  },
  (table) => [
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    /** SHA-256 hex digest of the token sent by e-mail. */
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    /** Set when the token is redeemed; a used token is never accepted again. */
    usedAt: timestamp("used_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("password_reset_tokens_user_id_idx").on(table.userId),
    index("password_reset_tokens_expires_at_idx").on(table.expiresAt),
  ],
);

export const oauthAccounts = sqliteTable(
  "oauth_accounts",
  {
    provider: text("provider", { enum: OAUTH_PROVIDERS }).notNull(),
    /** The provider's stable account id (Google `sub`, GitHub user id). */
    providerUserId: text("provider_user_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.provider, table.providerUserId] }),
    index("oauth_accounts_user_id_idx").on(table.userId),
  ],
);

/** Fixed-window counters, e.g. key `sign-in:<ip>` or `comment:<userId>`. */
export const rateLimits = sqliteTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    index("rate_limits_window_start_idx").on(table.windowStart),
    check("rate_limits_count_not_negative", sql`${table.count} >= 0`),
  ],
);

/** Mail "sent" by the dev transport, so password-reset links can be read without an SMTP server. */
export const outboxEmails = sqliteTable(
  "outbox_emails",
  {
    id: id(),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    bodyHtml: text("body_html"),
    createdAt: createdAt(),
  },
  (table) => [
    index("outbox_emails_to_email_idx").on(table.toEmail, table.createdAt),
    index("outbox_emails_created_at_idx").on(table.createdAt),
  ],
);
