ALTER TABLE `index_stats` ADD `current_weights` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `index_stats` ADD `warnings` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `index_stats` ADD `events` text DEFAULT '[]' NOT NULL;