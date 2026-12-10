CREATE TABLE `auth_account_challenges` (
	`challenge` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`user_id` text NOT NULL,
	`session_id_hash` text,
	`recovery_id_hash` text,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id_hash`,`user_id`) REFERENCES `sessions`(`id_hash`,`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recovery_id_hash`,`user_id`) REFERENCES `auth_recovery_grants`(`id_hash`,`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "auth_account_challenges_owner" CHECK(("auth_account_challenges"."purpose" = 'recover_passkey' AND "auth_account_challenges"."recovery_id_hash" IS NOT NULL AND "auth_account_challenges"."session_id_hash" IS NULL) OR ("auth_account_challenges"."purpose" IN ('replace_recovery', 'add_passkey', 'remove_passkey', 'register_passkey') AND "auth_account_challenges"."session_id_hash" IS NOT NULL AND "auth_account_challenges"."recovery_id_hash" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `auth_account_challenges_session_idx` ON `auth_account_challenges` (`session_id_hash`);--> statement-breakpoint
CREATE INDEX `auth_account_challenges_recovery_idx` ON `auth_account_challenges` (`recovery_id_hash`);--> statement-breakpoint
CREATE INDEX `auth_account_challenges_expires_idx` ON `auth_account_challenges` (`expires_at`);--> statement-breakpoint
CREATE TABLE `auth_recovery_grants` (
	`id_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `auth_recovery_grants_user_idx` ON `auth_recovery_grants` (`user_id`);--> statement-breakpoint
CREATE INDEX `auth_recovery_grants_expires_idx` ON `auth_recovery_grants` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `auth_recovery_grants_id_user_uq` ON `auth_recovery_grants` (`id_hash`,`user_id`);--> statement-breakpoint
CREATE TABLE `auth_recovery_limits` (
	`ip_key` text PRIMARY KEY NOT NULL,
	`fail_count` integer NOT NULL,
	`window_started_at` text,
	`locked_until` text,
	`attempt_id` text,
	`attempt_expires_at` text,
	`expires_at` text NOT NULL,
	CONSTRAINT "auth_recovery_limits_fail_count" CHECK("auth_recovery_limits"."fail_count" BETWEEN 0 AND 5),
	CONSTRAINT "auth_recovery_limits_attempt_pair" CHECK(("auth_recovery_limits"."attempt_id" IS NULL) = ("auth_recovery_limits"."attempt_expires_at" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `auth_recovery_limits_expires_idx` ON `auth_recovery_limits` (`expires_at`);--> statement-breakpoint
CREATE TABLE `auth_security_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`at` text NOT NULL,
	`event` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "auth_security_events_event" CHECK("auth_security_events"."event" IN ('email_failed', 'passkey_added'))
);
--> statement-breakpoint
CREATE INDEX `auth_security_events_user_at_idx` ON `auth_security_events` (`user_id`,`at`);--> statement-breakpoint
CREATE TABLE `recovery_code_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recovery_code_sets_user_id_unique` ON `recovery_code_sets` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `recovery_code_sets_id_user_uq` ON `recovery_code_sets` (`id`,`user_id`);--> statement-breakpoint
CREATE TABLE `__new_recovery_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`set_id` text NOT NULL,
	`user_id` text NOT NULL,
	`slot` integer NOT NULL,
	`code_hash` text NOT NULL,
	`salt` text NOT NULL,
	`iterations` integer NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`set_id`,`user_id`) REFERENCES `recovery_code_sets`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "recovery_codes_iterations_positive" CHECK("iterations" > 0),
	CONSTRAINT "recovery_codes_slot_range" CHECK("slot" BETWEEN 1 AND 10)
);
--> statement-breakpoint
-- Sửa tay (T07): bảng cũ không có set_id/slot. Chép với NULL để bảng cũ có dòng thì vướng NOT NULL và
-- cả migration dừng (Penn duyệt: có dòng thì dừng, hỏi Penn). Bảng trống thì câu này không làm gì.
INSERT INTO `__new_recovery_codes`("id", "set_id", "user_id", "slot", "code_hash", "salt", "iterations", "used_at", "created_at") SELECT "id", NULL, "user_id", NULL, "code_hash", "salt", "iterations", "used_at", "created_at" FROM `recovery_codes`;--> statement-breakpoint
DROP TABLE `recovery_codes`;--> statement-breakpoint
ALTER TABLE `__new_recovery_codes` RENAME TO `recovery_codes`;--> statement-breakpoint
CREATE INDEX `recovery_codes_user_idx` ON `recovery_codes` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `recovery_codes_set_slot_uq` ON `recovery_codes` (`set_id`,`slot`);--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_id_user_uq` ON `sessions` (`id_hash`,`user_id`);--> statement-breakpoint
CREATE TABLE `__new_login_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`at` text NOT NULL,
	`method` text NOT NULL,
	`result` text NOT NULL,
	`device_label` text,
	`country` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "login_log_method" CHECK("method" IN ('passkey', 'recovery')),
	CONSTRAINT "login_log_result" CHECK("result" IN ('ok', 'fail', 'locked'))
);
--> statement-breakpoint
INSERT INTO `__new_login_log`("id", "user_id", "at", "method", "result", "device_label", "country") SELECT "id", "user_id", "at", "method", "result", "device_label", "country" FROM `login_log`;--> statement-breakpoint
DROP TABLE `login_log`;--> statement-breakpoint
ALTER TABLE `__new_login_log` RENAME TO `login_log`;--> statement-breakpoint
CREATE INDEX `login_log_user_at_idx` ON `login_log` (`user_id`,`at`);