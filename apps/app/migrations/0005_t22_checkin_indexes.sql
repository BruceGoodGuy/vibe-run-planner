CREATE INDEX `activities_user_start_idx` ON `activities` (`user_id`,`start_at`);--> statement-breakpoint
CREATE INDEX `activities_user_shoe_idx` ON `activities` (`user_id`,`shoe_id`);--> statement-breakpoint
CREATE INDEX `checkins_user_activity_idx` ON `checkins` (`user_id`,`activity_id`);