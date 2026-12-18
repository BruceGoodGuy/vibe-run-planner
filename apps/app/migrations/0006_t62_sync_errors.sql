CREATE TABLE `sync_errors` (
	`user_id` text NOT NULL,
	`source` text NOT NULL,
	`code` text NOT NULL,
	`failed_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `source`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
