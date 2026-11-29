CREATE TABLE `oauth_accounts` (
	`provider` text NOT NULL,
	`provider_user_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`provider`, `provider_user_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `oauth_accounts_user_id_idx` ON `oauth_accounts` (`user_id`);--> statement-breakpoint
CREATE TABLE `outbox_emails` (
	`id` text PRIMARY KEY NOT NULL,
	`to_email` text NOT NULL,
	`subject` text NOT NULL,
	`body_text` text NOT NULL,
	`body_html` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `outbox_emails_to_email_idx` ON `outbox_emails` (`to_email`,`created_at`);--> statement-breakpoint
CREATE INDEX `outbox_emails_created_at_idx` ON `outbox_emails` (`created_at`);--> statement-breakpoint
CREATE TABLE `password_reset_tokens` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `password_reset_tokens_user_id_idx` ON `password_reset_tokens` (`user_id`);--> statement-breakpoint
CREATE INDEX `password_reset_tokens_expires_at_idx` ON `password_reset_tokens` (`expires_at`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_count_not_negative" CHECK("rate_limits"."count" >= 0)
);
--> statement-breakpoint
CREATE INDEX `rate_limits_window_start_idx` ON `rate_limits` (`window_start`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_agent` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_id_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_at_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`email_verified_at` integer,
	`password_hash` text,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`bio` text DEFAULT '' NOT NULL,
	`avatar_color` text DEFAULT 'cobalt' NOT NULL,
	`avatar_url` text,
	`is_private` integer DEFAULT false NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL,
	`is_editorial` integer DEFAULT false NOT NULL,
	`plan` text DEFAULT 'free' NOT NULL,
	`interests` text DEFAULT '[]' NOT NULL,
	`preferences` text DEFAULT '{}' NOT NULL,
	`onboarded_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT "users_email_lowercase" CHECK("users"."email" = lower("users"."email")),
	CONSTRAINT "users_username_format" CHECK(length("users"."username") between 3 and 20 and "users"."username" not glob '*[^a-z0-9_]*'),
	CONSTRAINT "users_display_name_not_blank" CHECK(length(trim("users"."display_name")) > 0),
	CONSTRAINT "users_plan_valid" CHECK("users"."plan" in ('free', 'pro', 'creator'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_created_at_idx` ON `users` (`created_at`);--> statement-breakpoint
CREATE TABLE `benchmarks` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`short_name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`region` text DEFAULT '' NOT NULL,
	`security_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`security_id`) REFERENCES `securities`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `benchmarks_security_id_idx` ON `benchmarks` (`security_id`);--> statement-breakpoint
CREATE INDEX `benchmarks_sort_order_idx` ON `benchmarks` (`sort_order`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sector` text NOT NULL,
	`industry` text DEFAULT '' NOT NULL,
	`country` text NOT NULL,
	`founded_year` integer,
	`logo_url` text,
	`aliases` text DEFAULT '[]' NOT NULL,
	CONSTRAINT "companies_name_not_blank" CHECK(length(trim("companies"."name")) > 0),
	CONSTRAINT "companies_sector_valid" CHECK("companies"."sector" in ('Technology', 'Communication & Media', 'Consumer Discretionary', 'Consumer Staples', 'Healthcare', 'Financials', 'Industrials', 'Energy', 'Materials', 'Utilities', 'Real Estate'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_slug_unique` ON `companies` (`slug`);--> statement-breakpoint
CREATE INDEX `companies_name_idx` ON `companies` (`name`);--> statement-breakpoint
CREATE INDEX `companies_sector_idx` ON `companies` (`sector`);--> statement-breakpoint
CREATE INDEX `companies_country_idx` ON `companies` (`country`);--> statement-breakpoint
CREATE TABLE `daily_bars` (
	`security_id` text NOT NULL,
	`date` text NOT NULL,
	`close` real NOT NULL,
	`adj_close` real NOT NULL,
	`volume` real,
	`source` text NOT NULL,
	PRIMARY KEY(`security_id`, `date`),
	FOREIGN KEY (`security_id`) REFERENCES `securities`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "daily_bars_date_shape" CHECK("daily_bars"."date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "daily_bars_prices_positive" CHECK("daily_bars"."close" > 0 and "daily_bars"."adj_close" > 0)
);
--> statement-breakpoint
CREATE INDEX `daily_bars_date_idx` ON `daily_bars` (`date`);--> statement-breakpoint
CREATE TABLE `exchanges` (
	`mic` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`country` text NOT NULL,
	`currency` text NOT NULL,
	`timezone` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fx_rates` (
	`base` text NOT NULL,
	`quote` text NOT NULL,
	`date` text NOT NULL,
	`rate` real NOT NULL,
	`source` text NOT NULL,
	PRIMARY KEY(`base`, `quote`, `date`),
	CONSTRAINT "fx_rates_date_shape" CHECK("fx_rates"."date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "fx_rates_rate_positive" CHECK("fx_rates"."rate" > 0)
);
--> statement-breakpoint
CREATE TABLE `securities` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`ticker` text NOT NULL,
	`mic` text NOT NULL,
	`symbol` text NOT NULL,
	`currency` text NOT NULL,
	`type` text DEFAULT 'common' NOT NULL,
	`size_tier` text NOT NULL,
	`listed_since` text,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mic`) REFERENCES `exchanges`(`mic`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "securities_ticker_not_blank" CHECK(length(trim("securities"."ticker")) > 0),
	CONSTRAINT "securities_type_valid" CHECK("securities"."type" in ('common', 'etf')),
	CONSTRAINT "securities_size_tier_valid" CHECK("securities"."size_tier" in ('mega', 'large', 'mid', 'small'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `securities_symbol_unique` ON `securities` (`symbol`);--> statement-breakpoint
CREATE UNIQUE INDEX `securities_ticker_mic_unique` ON `securities` (`ticker`,`mic`);--> statement-breakpoint
CREATE INDEX `securities_company_id_idx` ON `securities` (`company_id`);--> statement-breakpoint
CREATE INDEX `securities_mic_idx` ON `securities` (`mic`);--> statement-breakpoint
CREATE INDEX `securities_type_idx` ON `securities` (`type`,`is_active`);--> statement-breakpoint
CREATE TABLE `security_fundamentals` (
	`security_id` text PRIMARY KEY NOT NULL,
	`shares_outstanding` real,
	`market_cap` real,
	`currency` text NOT NULL,
	`as_of` text NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`security_id`) REFERENCES `securities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `index_constituents` (
	`version_id` text NOT NULL,
	`security_id` text NOT NULL,
	`target_weight` real NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`rationale` text,
	`evidence` text,
	PRIMARY KEY(`version_id`, `security_id`),
	FOREIGN KEY (`version_id`) REFERENCES `index_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`security_id`) REFERENCES `securities`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "index_constituents_weight_range" CHECK("index_constituents"."target_weight" >= 0 and "index_constituents"."target_weight" <= 1),
	CONSTRAINT "index_constituents_position_not_negative" CHECK("index_constituents"."position" >= 0)
);
--> statement-breakpoint
CREATE INDEX `index_constituents_security_idx` ON `index_constituents` (`security_id`);--> statement-breakpoint
CREATE TABLE `index_stats` (
	`index_id` text PRIMARY KEY NOT NULL,
	`as_of` text NOT NULL,
	`value` real NOT NULL,
	`change_1d` real,
	`ret_1w` real,
	`ret_1m` real,
	`ret_3m` real,
	`ret_6m` real,
	`ret_ytd` real,
	`ret_1y` real,
	`ret_5y` real,
	`ret_all` real,
	`pr_ret_all` real,
	`live_return` real,
	`volatility` real,
	`max_drawdown` real,
	`effective_start` text,
	`constituents_count` integer DEFAULT 0 NOT NULL,
	`sector_weights` text DEFAULT '[]' NOT NULL,
	`country_weights` text DEFAULT '[]' NOT NULL,
	`sparkline` text DEFAULT '[]' NOT NULL,
	`data_source` text NOT NULL,
	`is_demo` integer NOT NULL,
	`computed_at` integer NOT NULL,
	`spec_hash` text NOT NULL,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "index_stats_as_of_shape" CHECK("index_stats"."as_of" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "index_stats_constituents_count_not_negative" CHECK("index_stats"."constituents_count" >= 0)
);
--> statement-breakpoint
CREATE INDEX `index_stats_change_1d_idx` ON `index_stats` (`change_1d`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_1w_idx` ON `index_stats` (`ret_1w`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_1m_idx` ON `index_stats` (`ret_1m`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_3m_idx` ON `index_stats` (`ret_3m`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_6m_idx` ON `index_stats` (`ret_6m`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_ytd_idx` ON `index_stats` (`ret_ytd`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_1y_idx` ON `index_stats` (`ret_1y`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_5y_idx` ON `index_stats` (`ret_5y`);--> statement-breakpoint
CREATE INDEX `index_stats_ret_all_idx` ON `index_stats` (`ret_all`);--> statement-breakpoint
CREATE INDEX `index_stats_constituents_count_idx` ON `index_stats` (`constituents_count`);--> statement-breakpoint
CREATE TABLE `index_values` (
	`index_id` text NOT NULL,
	`date` text NOT NULL,
	`pr` real NOT NULL,
	`tr` real NOT NULL,
	`is_backtest` integer NOT NULL,
	PRIMARY KEY(`index_id`, `date`),
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "index_values_date_shape" CHECK("index_values"."date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE TABLE `index_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`index_id` text NOT NULL,
	`version` integer NOT NULL,
	`effective_from` text NOT NULL,
	`weighting_method` text DEFAULT 'equal' NOT NULL,
	`rebalance_frequency` text DEFAULT 'quarterly' NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "index_versions_version_positive" CHECK("index_versions"."version" >= 1),
	CONSTRAINT "index_versions_effective_from_shape" CHECK("index_versions"."effective_from" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "index_versions_weighting_method_valid" CHECK("index_versions"."weighting_method" in ('equal', 'custom', 'market_cap')),
	CONSTRAINT "index_versions_rebalance_frequency_valid" CHECK("index_versions"."rebalance_frequency" in ('none', 'monthly', 'quarterly', 'semiannual', 'annual'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `index_versions_index_version_unique` ON `index_versions` (`index_id`,`version`);--> statement-breakpoint
CREATE INDEX `index_versions_effective_from_idx` ON `index_versions` (`index_id`,`effective_from`);--> statement-breakpoint
CREATE TABLE `indices` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`thesis` text DEFAULT '' NOT NULL,
	`category` text NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`icon` text DEFAULT 'sparkles' NOT NULL,
	`color` text DEFAULT 'cobalt' NOT NULL,
	`type` text DEFAULT 'curated' NOT NULL,
	`rules` text,
	`visibility` text DEFAULT 'private' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`is_example` integer DEFAULT false NOT NULL,
	`is_editor_pick` integer DEFAULT false NOT NULL,
	`forked_from_id` text,
	`base_value` real DEFAULT 1000 NOT NULL,
	`start_date` text NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`benchmark_id` text,
	`default_return_type` text DEFAULT 'total' NOT NULL,
	`eligibility` text,
	`current_version_id` text,
	`published_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`forked_from_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`benchmark_id`) REFERENCES `benchmarks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`current_version_id`) REFERENCES `index_versions`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "indices_name_not_blank" CHECK(length(trim("indices"."name")) > 0),
	CONSTRAINT "indices_slug_format" CHECK("indices"."slug" = lower("indices"."slug") and length("indices"."slug") between 3 and 60),
	CONSTRAINT "indices_base_value_positive" CHECK("indices"."base_value" > 0),
	CONSTRAINT "indices_start_date_shape" CHECK("indices"."start_date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "indices_type_valid" CHECK("indices"."type" in ('curated', 'rules_based')),
	CONSTRAINT "indices_visibility_valid" CHECK("indices"."visibility" in ('public', 'private')),
	CONSTRAINT "indices_status_valid" CHECK("indices"."status" in ('draft', 'published')),
	CONSTRAINT "indices_default_return_type_valid" CHECK("indices"."default_return_type" in ('total', 'price')),
	CONSTRAINT "indices_published_has_date" CHECK("indices"."status" <> 'published' or "indices"."published_at" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `indices_slug_unique` ON `indices` (`slug`);--> statement-breakpoint
CREATE INDEX `indices_owner_idx` ON `indices` (`owner_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `indices_public_idx` ON `indices` (`visibility`,`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `indices_category_idx` ON `indices` (`category`,`visibility`,`status`);--> statement-breakpoint
CREATE INDEX `indices_editor_pick_idx` ON `indices` (`is_editor_pick`);--> statement-breakpoint
CREATE INDEX `indices_example_idx` ON `indices` (`is_example`);--> statement-breakpoint
CREATE INDEX `indices_forked_from_idx` ON `indices` (`forked_from_id`);--> statement-breakpoint
CREATE INDEX `indices_benchmark_idx` ON `indices` (`benchmark_id`);--> statement-breakpoint
CREATE INDEX `indices_current_version_idx` ON `indices` (`current_version_id`);--> statement-breakpoint
CREATE INDEX `indices_created_at_idx` ON `indices` (`created_at`);--> statement-breakpoint
CREATE TABLE `collection_items` (
	`collection_id` text NOT NULL,
	`index_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`added_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`collection_id`, `index_id`),
	FOREIGN KEY (`collection_id`) REFERENCES `collections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `collection_items_index_idx` ON `collection_items` (`index_id`);--> statement-breakpoint
CREATE INDEX `collection_items_position_idx` ON `collection_items` (`collection_id`,`position`);--> statement-breakpoint
CREATE TABLE `collections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_public` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "collections_name_not_blank" CHECK(length(trim("collections"."name")) > 0)
);
--> statement-breakpoint
CREATE INDEX `collections_user_idx` ON `collections` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`index_id` text NOT NULL,
	`user_id` text NOT NULL,
	`parent_id` text,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comments_body_not_blank" CHECK(length(trim("comments"."body")) > 0),
	CONSTRAINT "comments_not_own_parent" CHECK("comments"."parent_id" is null or "comments"."parent_id" <> "comments"."id")
);
--> statement-breakpoint
CREATE INDEX `comments_index_idx` ON `comments` (`index_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `comments_parent_idx` ON `comments` (`parent_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `comments_user_idx` ON `comments` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `index_follows` (
	`user_id` text NOT NULL,
	`index_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`user_id`, `index_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `index_follows_index_idx` ON `index_follows` (`index_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `index_follows_user_idx` ON `index_follows` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `index_likes` (
	`user_id` text NOT NULL,
	`index_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`user_id`, `index_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `index_likes_index_idx` ON `index_likes` (`index_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `index_likes_user_idx` ON `index_likes` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `index_of_the_day` (
	`date` text PRIMARY KEY NOT NULL,
	`index_id` text NOT NULL,
	`source` text NOT NULL,
	`blurb` text,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "index_of_the_day_date_shape" CHECK("index_of_the_day"."date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "index_of_the_day_source_valid" CHECK("index_of_the_day"."source" in ('editorial', 'community'))
);
--> statement-breakpoint
CREATE INDEX `index_of_the_day_index_idx` ON `index_of_the_day` (`index_id`);--> statement-breakpoint
CREATE TABLE `index_saves` (
	`user_id` text NOT NULL,
	`index_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`user_id`, `index_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `index_saves_index_idx` ON `index_saves` (`index_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `index_saves_user_idx` ON `index_saves` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `index_views` (
	`index_id` text NOT NULL,
	`day` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`index_id`, `day`),
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "index_views_day_shape" CHECK("index_views"."day" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "index_views_count_not_negative" CHECK("index_views"."count" >= 0)
);
--> statement-breakpoint
CREATE INDEX `index_views_day_idx` ON `index_views` (`day`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`actor_id` text,
	`index_id` text,
	`comment_id` text,
	`data` text,
	`read_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`index_id`) REFERENCES `indices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`comment_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_user_idx` ON `notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_unread_idx` ON `notifications` (`user_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `notifications_actor_idx` ON `notifications` (`actor_id`);--> statement-breakpoint
CREATE INDEX `notifications_index_idx` ON `notifications` (`index_id`);--> statement-breakpoint
CREATE INDEX `notifications_comment_idx` ON `notifications` (`comment_id`);--> statement-breakpoint
CREATE TABLE `user_follows` (
	`follower_id` text NOT NULL,
	`following_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`follower_id`, `following_id`),
	FOREIGN KEY (`follower_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`following_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_follows_not_self" CHECK("user_follows"."follower_id" <> "user_follows"."following_id")
);
--> statement-breakpoint
CREATE INDEX `user_follows_following_idx` ON `user_follows` (`following_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `user_follows_follower_idx` ON `user_follows` (`follower_id`,`created_at`);