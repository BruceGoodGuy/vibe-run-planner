CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`source` text NOT NULL,
	`source_activity_id` text NOT NULL,
	`start_at` text NOT NULL,
	`local_date` text NOT NULL,
	`sport` text NOT NULL,
	`name` text,
	`duration_s` real NOT NULL,
	`distance_m` real NOT NULL,
	`elevation_gain_m` real,
	`avg_hr` integer,
	`max_hr` integer,
	`fit_object_key` text,
	`shoe_id` text,
	`matched_workout_id` text,
	`metrics` text,
	`metrics_version` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shoe_id`,`user_id`) REFERENCES `shoes`(`id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "activities_duration_nonneg" CHECK("activities"."duration_s" >= 0),
	CONSTRAINT "activities_distance_nonneg" CHECK("activities"."distance_m" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `activities_source_uq` ON `activities` (`user_id`,`source`,`source_activity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `activities_id_user_uq` ON `activities` (`id`,`user_id`);--> statement-breakpoint
CREATE INDEX `activities_user_date_idx` ON `activities` (`user_id`,`local_date`);--> statement-breakpoint
CREATE TABLE `checkins` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`activity_id` text,
	`workout_id` text,
	`rpe` integer,
	`pain` text,
	`legs_feel` integer,
	`note` text,
	`client_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`,`user_id`) REFERENCES `activities`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "checkins_rpe_range" CHECK("checkins"."rpe" IS NULL OR ("checkins"."rpe" BETWEEN 0 AND 10))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checkins_client_uq` ON `checkins` (`user_id`,`client_id`);--> statement-breakpoint
CREATE TABLE `credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`public_key` text NOT NULL,
	`sign_count` integer DEFAULT 0 NOT NULL,
	`transports` text NOT NULL,
	`device_label` text,
	`backed_up` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`last_used_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `credentials_credential_id_unique` ON `credentials` (`credential_id`);--> statement-breakpoint
CREATE INDEX `credentials_user_idx` ON `credentials` (`user_id`);--> statement-breakpoint
CREATE TABLE `health_daily` (
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`resting_hr` integer,
	`hrv_ms` integer,
	`sleep_duration_s` real,
	`sleep_score` integer,
	`source` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `local_date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `insights` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`activity_id` text,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`prompt` text NOT NULL,
	`raw_output` text NOT NULL,
	`verification` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`,`user_id`) REFERENCES `activities`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `insights_user_idx` ON `insights` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `laps` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_id` text NOT NULL,
	`user_id` text NOT NULL,
	`lap_index` integer NOT NULL,
	`duration_s` real NOT NULL,
	`distance_m` real NOT NULL,
	`avg_hr` integer,
	`max_hr` integer,
	`avg_cadence` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`,`user_id`) REFERENCES `activities`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `laps_activity_idx_uq` ON `laps` (`activity_id`,`lap_index`);--> statement-breakpoint
CREATE TABLE `login_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`at` text NOT NULL,
	`method` text NOT NULL,
	`result` text NOT NULL,
	`device_label` text,
	`country` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `login_log_user_at_idx` ON `login_log` (`user_id`,`at`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`name` text NOT NULL,
	`race_date` text,
	`engine_version` integer NOT NULL,
	`inputs_snapshot` text NOT NULL,
	`inputs_hash` text NOT NULL,
	`validation` text NOT NULL,
	`created_at` text NOT NULL,
	`activated_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plans_user_idx` ON `plans` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plans_id_user_uq` ON `plans` (`id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plans_one_active_uq` ON `plans` (`user_id`) WHERE "plans"."status" = 'active';--> statement-breakpoint
CREATE TABLE `profile_items` (
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`source` text NOT NULL,
	`recorded_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`source` text NOT NULL,
	`diff` text NOT NULL,
	`validation` text NOT NULL,
	`status` text NOT NULL,
	`reason` text,
	`created_at` text NOT NULL,
	`decided_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`,`user_id`) REFERENCES `plans`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `proposals_user_status_idx` ON `proposals` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` text NOT NULL,
	`last_success_at` text,
	`failure_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscriptions_user_idx` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `recovery_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`salt` text NOT NULL,
	`iterations` integer NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "recovery_codes_iterations_positive" CHECK("recovery_codes"."iterations" > 0)
);
--> statement-breakpoint
CREATE INDEX `recovery_codes_user_idx` ON `recovery_codes` (`user_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`revoked_at` text,
	`device_label` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `shoes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`initial_distance_m` real DEFAULT 0 NOT NULL,
	`retired_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `shoes_user_idx` ON `shoes` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `shoes_id_user_uq` ON `shoes` (`id`,`user_id`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`user_id` text NOT NULL,
	`source` text NOT NULL,
	`last_synced_at` text NOT NULL,
	`cursor` text,
	PRIMARY KEY(`user_id`, `source`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`seq` integer NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`structure` text NOT NULL,
	`planned_distance_m` real,
	`planned_duration_s` real,
	`trace` text NOT NULL,
	`criteria` text,
	`external_event_id` text,
	`status` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`,`user_id`) REFERENCES `plans`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workouts_user_date_idx` ON `workouts` (`user_id`,`local_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `workouts_plan_seq_uq` ON `workouts` (`plan_id`,`seq`);