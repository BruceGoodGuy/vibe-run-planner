ALTER TABLE `workouts` ADD `push_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `workouts` ADD `push_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `workouts` ADD `push_error` text;--> statement-breakpoint
ALTER TABLE `workouts` ADD `push_at` text;